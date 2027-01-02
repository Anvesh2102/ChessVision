import io
import json
import os
import re
import urllib.request
from pathlib import Path

import chess
import chess.engine
import chess.pgn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# ---------------------------------------------------------------------------
# App Setup & CORS
# ---------------------------------------------------------------------------
app = FastAPI(title="ChessVision API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Lock this down to your Vercel URL later if needed
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DEFAULT_STOCKFISH = Path(__file__).resolve().parent / "engines" / "stockfish" / "stockfish.exe"
STOCKFISH_PATH = Path(os.getenv("STOCKFISH_PATH", str(DEFAULT_STOCKFISH)))


# Used to decode Chess.com's compact 2-char-per-move format
CHESSCOM_ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?"
PROMO_PIECES = {
    "~": chess.QUEEN,
    "{": chess.KNIGHT,
    "}": chess.ROOK,
    "^": chess.BISHOP,
}


# ---------------------------------------------------------------------------
# Request Models (Pydantic validates incoming JSON payloads automatically)
# ---------------------------------------------------------------------------
class PGNRequest(BaseModel):
    pgn_text: str


class FENRequest(BaseModel):
    fen: str
    depth: int = 12


class GameAnalysisRequest(BaseModel):
    fens: list[str]
    depth: int = 10


class URLImportRequest(BaseModel):
    url: str


# ---------------------------------------------------------------------------
# Internal Helpers
# ---------------------------------------------------------------------------
def analyze_board(engine: chess.engine.SimpleEngine, board: chess.Board, depth: int) -> dict:
    """Run Stockfish on a single board position and return the top 3 moves + eval."""
    infos = engine.analyse(
        board,
        chess.engine.Limit(depth=depth),
        multipv=3,
    )

    # python-chess returns a dict when only 1 legal move exists, otherwise a list
    if isinstance(infos, dict):
        infos = [infos]

    top_moves = []
    for rank, info in enumerate(infos, start=1):
        pv = info.get("pv")
        if not pv:
            continue

        move = pv[0]
        score = info["score"].white()

        if score.is_mate():
            eval_type, eval_value = "mate", score.mate()
        else:
            eval_type, eval_value = "cp", score.score()

        top_moves.append({
            "rank": rank,
            "uci": move.uci(),
            "san": board.san(move),
            "eval_type": eval_type,
            "eval_value": eval_value,
        })

    best = top_moves[0] if top_moves else None
    return {
        "success": True,
        "fen": board.fen(),
        "eval_type": best["eval_type"] if best else "cp",
        "eval_value": best["eval_value"] if best else 0,
        "best_move_uci": best["uci"] if best else None,
        "best_move_san": best["san"] if best else None,
        "top_moves": top_moves,
        "depth": depth,
    }


def decode_chesscom_movelist(move_list: str, headers: dict, initial_setup: str = "") -> str:
    """Convert Chess.com's encoded moveList string and headers into a standard PGN."""
    board = chess.Board(initial_setup) if initial_setup else chess.Board()
    game = chess.pgn.Game()

    for key, value in (headers or {}).items():
        if value is not None:
            game.headers[key] = str(value)

    node = game
    for i in range(0, len(move_list), 2):
        from_idx = CHESSCOM_ALPHABET.index(move_list[i])
        from_sq = chess.square(from_idx % 8, from_idx // 8)
        to_char = move_list[i + 1]

        promotion = None
        if to_char in PROMO_PIECES:
            promotion = PROMO_PIECES[to_char]
            # Find the legal promotion move matching this starting square and piece
            to_sq = next(
                (m.to_square for m in board.legal_moves if m.from_square == from_sq and m.promotion == promotion),
                None,
            )
            if to_sq is None:
                continue
        else:
            to_idx = CHESSCOM_ALPHABET.index(to_char)
            to_sq = chess.square(to_idx % 8, to_idx // 8)

        move = chess.Move(from_sq, to_sq, promotion=promotion)
        # Default to queen promotion if a pawn reaches the last rank without a promo char
        if move not in board.legal_moves and promotion is None:
            queen_move = chess.Move(from_sq, to_sq, promotion=chess.QUEEN)
            if queen_move in board.legal_moves:
                move = queen_move

        board.push(move)
        node = node.add_variation(move)

    return str(game)


# ---------------------------------------------------------------------------
# API Routes
# ---------------------------------------------------------------------------
@app.get("/")
def home():
    """Health-check endpoint to confirm the backend is running."""
    return {"message": "ChessVision Backend is running!"}


@app.post("/api/validate-pgn")
def validate_pgn(request: PGNRequest):
    """Quickly verify that a PGN string contains a valid game with at least one move."""
    try:
        game = chess.pgn.read_game(io.StringIO(request.pgn_text))

        if game is None:
            return {"valid": False, "message": "No valid chess game found."}

        if game.errors:
            return {
                "valid": False,
                "message": "PGN contains errors.",
                "errors": [str(error) for error in game.errors],
            }

        if game.end().ply() == 0:
            return {"valid": False, "message": "No valid chess moves found in this PGN."}

        return {
            "valid": True,
            "message": "PGN validated successfully!",
            "white": game.headers.get("White"),
            "black": game.headers.get("Black"),
            "result": game.headers.get("Result"),
            "total_moves": game.end().ply() // 2,
        }
    except Exception as error:
        return {"valid": False, "message": str(error)}


@app.post("/api/parse-pgn")
def parse_pgn(request: PGNRequest):
    """Parse a PGN string into headers plus a move-by-move list with FEN after each ply."""
    try:
        game = chess.pgn.read_game(io.StringIO(request.pgn_text))

        if game is None:
            return {"valid": False, "message": "No valid chess game found."}

        if game.errors:
            return {
                "valid": False,
                "message": "PGN contains errors.",
                "errors": [str(error) for error in game.errors],
            }

        board = game.board()
        initial_fen = board.fen()
        moves = []

        for ply_index, move in enumerate(game.mainline_moves(), start=1):
            san = board.san(move)   # Human-readable, e.g. "e4", "Nf3"
            uci = move.uci()        # Coordinate format, e.g. "e2e4", "g1f3"
            board.push(move)

            moves.append({
                "ply": ply_index,
                "move_number": (ply_index + 1) // 2,
                "color": "white" if ply_index % 2 == 1 else "black",
                "san": san,
                "uci": uci,
                "fen": board.fen(),
            })

        if not moves:
            return {"valid": False, "message": "No valid chess moves found in this PGN."}

        return {
            "valid": True,
            "headers": {
                "white": game.headers.get("White", "Unknown"),
                "black": game.headers.get("Black", "Unknown"),
                "result": game.headers.get("Result", "*"),
                "event": game.headers.get("Event", ""),
                "date": game.headers.get("Date", ""),
            },
            "initial_fen": initial_fen,
            "total_plies": len(moves),
            "moves": moves,
        }
    except Exception as error:
        return {"valid": False, "message": str(error)}


@app.post("/api/analyze-position")
def analyze_position(request: FENRequest):
    """Analyze a single FEN position using Stockfish."""
    if not STOCKFISH_PATH.exists():
        return {"success": False, "message": f"Stockfish executable not found at {STOCKFISH_PATH}"}

    try:
        board = chess.Board(request.fen)
    except ValueError as error:
        return {"success": False, "message": f"Invalid FEN: {error}"}

    try:
        with chess.engine.SimpleEngine.popen_uci(str(STOCKFISH_PATH)) as engine:
            return analyze_board(engine, board, request.depth)
    except Exception as error:
        return {"success": False, "message": f"Engine error: {error}"}


@app.post("/api/analyze-game")
def analyze_game(request: GameAnalysisRequest):
    """Analyze all FEN positions in a game using one Stockfish session for speed."""
    if not STOCKFISH_PATH.exists():
        return {"success": False, "message": f"Stockfish executable not found at {STOCKFISH_PATH}"}

    if not request.fens:
        return {"success": False, "message": "No FEN positions provided."}

    try:
        results = {}
        with chess.engine.SimpleEngine.popen_uci(str(STOCKFISH_PATH)) as engine:
            for fen in request.fens:
                board = chess.Board(fen)
                results[fen] = analyze_board(engine, board, request.depth)

        return {
            "success": True,
            "depth": request.depth,
            "analyses": results,
        }
    except Exception as error:
        return {"success": False, "message": f"Engine error: {error}"}


@app.post("/api/import-url")
def import_url(request: URLImportRequest):
    """Fetch a public game from Lichess or Chess.com and return parsed game data."""
    url = request.url.strip()

    try:
        # Lichess: direct public PGN export API
        lichess_match = re.search(r"lichess\.org/([a-zA-Z0-9]{8})", url)
        if lichess_match:
            game_id = lichess_match.group(1)
            export_url = f"https://lichess.org/game/export/{game_id}?clocks=0&evals=0"
            req = urllib.request.Request(export_url, headers={"User-Agent": "ChessVision/1.0"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                pgn_text = resp.read().decode("utf-8")

            return parse_pgn(PGNRequest(pgn_text=pgn_text))

        # Chess.com: callback API returns encoded moveList + pgnHeaders
        chesscom_match = re.search(
            r"chess\.com/(?:analysis/)?(?:game/(live|daily)|(live|daily)/game|game)/(\d+)",
            url,
            re.IGNORECASE,
        )
        if chesscom_match:
            game_type = (chesscom_match.group(1) or chesscom_match.group(2) or "live").lower()
            game_id = chesscom_match.group(3)
            api_url = f"https://www.chess.com/callback/{game_type}/game/{game_id}"
            req = urllib.request.Request(api_url, headers={"User-Agent": "ChessVision/1.0"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read().decode("utf-8"))

            game_data = data.get("game", {})
            move_list = game_data.get("moveList")

            if not move_list:
                return {"valid": False, "message": "Chess.com did not return move data for this game."}

            pgn_text = decode_chesscom_movelist(
                move_list=move_list,
                headers=game_data.get("pgnHeaders", {}),
                initial_setup=game_data.get("initialSetup", ""),
            )
            return parse_pgn(PGNRequest(pgn_text=pgn_text))

        if "chess.com" in url.lower():
            return {
                "valid": False,
                "message": "Please paste a full Chess.com game URL (e.g., https://www.chess.com/game/live/1234567890).",
            }

        return {
            "valid": False,
            "message": "Unsupported URL. Please paste a Lichess or Chess.com game link.",
        }
    except Exception as error:
        return {"valid": False, "message": f"Failed to import game: {error}"}