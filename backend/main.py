import io
import re
import chess.pgn
from pathlib import Path
import chess.engine
import urllib.request

from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="ChessVision API")
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PGNRequest(BaseModel):
    pgn_text: str


STOCKFISH_PATH = Path(__file__).parent / "engines" / "stockfish" / "stockfish.exe"

class FENRequest(BaseModel):
    fen: str
    depth: int = 12

@app.get("/")
def home():
    return {"message": "ChessVision Backend is running!"}


@app.post("/api/validate-pgn")
def validate_pgn(request: PGNRequest):

    try:
        pgn_io = io.StringIO(request.pgn_text)
        game = chess.pgn.read_game(pgn_io)

        if game is None:
            return {
                "valid": False,
                "message": "No valid chess game found."
            }

        if game.errors:
            return {
                "valid": False,
                "message": "PGN contains errors.",
                "errors": [str(error) for error in game.errors]
            }

        if game.end().ply() == 0:
            return {
                "valid": False,
                "message": "No valid chess moves found in this PGN."
            }

        return {
            "valid": True,
            "message": "PGN validated successfully!",
            "white": game.headers.get("White"),
            "black": game.headers.get("Black"),
            "result": game.headers.get("Result"),
            "total_moves": game.end().ply() // 2
        }

    except Exception as error:
        return {
            "valid": False,
            "message": str(error)
        }

@app.post("/api/parse-pgn")
def parse_pgn(request: PGNRequest):
    try:
        pgn_io = io.StringIO(request.pgn_text)
        game = chess.pgn.read_game(pgn_io)

        if game is None:
            return {
                "valid": False,
                "message": "No valid chess game found."
            }

        if game.errors:
            return {
                "valid": False,
                "message": "PGN contains errors.",
                "errors": [str(error) for error in game.errors]
            }

        board = game.board()
        initial_fen = board.fen()
        moves = []

        for ply_index, move in enumerate(game.mainline_moves(), start=1):
            san = board.san(move)   # Human-readable, e.g. "e4", "Nf3", "Qxf7#"
            uci = move.uci()        # Engine format, e.g. "e2e4", "g1f3"
            board.push(move)

            moves.append({
                "ply": ply_index,
                "move_number": (ply_index + 1) // 2,
                "color": "white" if ply_index % 2 == 1 else "black",
                "san": san,
                "uci": uci,
                "fen": board.fen()
            })

        if len(moves) == 0:
            return {
                "valid": False,
                "message": "No valid chess moves found in this PGN."
            }

        return {
            "valid": True,
            "headers": {
                "white": game.headers.get("White", "Unknown"),
                "black": game.headers.get("Black", "Unknown"),
                "result": game.headers.get("Result", "*"),
                "event": game.headers.get("Event", ""),
                "date": game.headers.get("Date", "")
            },
            "initial_fen": initial_fen,
            "total_plies": len(moves),
            "moves": moves
        }

    except Exception as error:
        return {
            "valid": False,
            "message": str(error)
        }

@app.post("/api/analyze-position")
def analyze_position(request: FENRequest):
    if not STOCKFISH_PATH.exists():
        return {
            "success": False,
            "message": f"Stockfish executable not found at {STOCKFISH_PATH}"
        }

    try:
        board = chess.Board(request.fen)
    except ValueError as error:
        return {
            "success": False,
            "message": f"Invalid FEN: {error}"
        }

    try:
        with chess.engine.SimpleEngine.popen_uci(str(STOCKFISH_PATH)) as engine:
            # multipv=3 asks Stockfish for the top 3 best moves
            infos = engine.analyse(
                board,
                chess.engine.Limit(depth=request.depth),
                multipv=3
            )

            # python-chess returns a dict if only 1 legal move exists, else a list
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
                    eval_type = "mate"
                    eval_value = score.mate()
                else:
                    eval_type = "cp"
                    eval_value = score.score()

                top_moves.append({
                    "rank": rank,
                    "uci": move.uci(),
                    "san": board.san(move),
                    "eval_type": eval_type,
                    "eval_value": eval_value
                })

            best = top_moves[0] if top_moves else None

            return {
                "success": True,
                "fen": request.fen,
                "eval_type": best["eval_type"] if best else "cp",
                "eval_value": best["eval_value"] if best else 0,
                "best_move_uci": best["uci"] if best else None,
                "best_move_san": best["san"] if best else None,
                "top_moves": top_moves,
                "depth": request.depth
            }
    except Exception as error:
        return {
            "success": False,
            "message": f"Engine error: {error}"
        }

class GameAnalysisRequest(BaseModel):
    fens: list[str]
    depth: int = 10


@app.post("/api/analyze-game")
def analyze_game(request: GameAnalysisRequest):
    if not STOCKFISH_PATH.exists():
        return {
            "success": False,
            "message": f"Stockfish executable not found at {STOCKFISH_PATH}"
        }

    if not request.fens:
        return {
            "success": False,
            "message": "No FEN positions provided."
        }

    results = {}

    try:
        # Open Stockfish ONCE for the entire game (much faster!)
        with chess.engine.SimpleEngine.popen_uci(str(STOCKFISH_PATH)) as engine:
            for fen in request.fens:
                board = chess.Board(fen)

                infos = engine.analyse(
                    board,
                    chess.engine.Limit(depth=request.depth),
                    multipv=3
                )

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
                        eval_type = "mate"
                        eval_value = score.mate()
                    else:
                        eval_type = "cp"
                        eval_value = score.score()

                    top_moves.append({
                        "rank": rank,
                        "uci": move.uci(),
                        "san": board.san(move),
                        "eval_type": eval_type,
                        "eval_value": eval_value
                    })

                best = top_moves[0] if top_moves else None
                results[fen] = {
                    "success": True,
                    "fen": fen,
                    "eval_type": best["eval_type"] if best else "cp",
                    "eval_value": best["eval_value"] if best else 0,
                    "best_move_uci": best["uci"] if best else None,
                    "best_move_san": best["san"] if best else None,
                    "top_moves": top_moves,
                    "depth": request.depth
                }

        return {
            "success": True,
            "depth": request.depth,
            "analyses": results
        }
    except Exception as error:
        return {
            "success": False,
            "message": f"Engine error: {error}"
        }


class URLImportRequest(BaseModel):
    url: str

CHESSCOM_ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?"
PROMO_PIECES = {"~": chess.QUEEN, "{": chess.KNIGHT, "}": chess.ROOK, "^": chess.BISHOP}


def decode_chesscom_movelist(move_list: str, headers: dict, initial_setup: str = "") -> str:
    board = chess.Board(initial_setup) if initial_setup else chess.Board()
    game = chess.pgn.Game()

    # Copy headers (White, Black, Result, Date, etc.)
    for key, value in (headers or {}).items():
        if value is not None:
            game.headers[key] = str(value)

    node = game
    for i in range(0, len(move_list), 2):
        from_char = move_list[i]
        to_char = move_list[i + 1]

        from_idx = CHESSCOM_ALPHABET.index(from_char)
        from_sq = chess.square(from_idx % 8, from_idx // 8)

        promotion = None
        if to_char in PROMO_PIECES:
            promotion = PROMO_PIECES[to_char]
            # Infer destination square for promotion from the moving pawn's rank direction
            piece = board.piece_at(from_sq)
            to_rank = 7 if (piece and piece.color == chess.WHITE) else 0
            # Fallback: try legal moves matching from_sq + promotion
            to_sq = None
            for m in board.legal_moves:
                if m.from_square == from_sq and m.promotion == promotion:
                    to_sq = m.to_square
                    break
            if to_sq is None:
                continue
        else:
            to_idx = CHESSCOM_ALPHABET.index(to_char)
            to_sq = chess.square(to_idx % 8, to_idx // 8)

        move = chess.Move(from_sq, to_sq, promotion=promotion)
        # Default to Queen promotion if a pawn reaches the last rank without a promo char
        if move not in board.legal_moves and promotion is None:
            queen_move = chess.Move(from_sq, to_sq, promotion=chess.QUEEN)
            if queen_move in board.legal_moves:
                move = queen_move

        board.push(move)
        node = node.add_variation(move)

    return str(game)


@app.post("/api/import-url")
def import_url(request: URLImportRequest):
    url = request.url.strip()

    try:
        # Handle Lichess URLs (e.g. https://lichess.org/AbCdEfGh or .../AbCdEfGh/black)
        lichess_match = re.search(r"lichess\.org/([a-zA-Z0-9]{8})", url)
        if lichess_match:
            game_id = lichess_match.group(1)
            export_url = f"https://lichess.org/game/export/{game_id}?clocks=0&evals=0"
            req = urllib.request.Request(
                export_url,
                headers={"User-Agent": "ChessVision/1.0"}
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                pgn_text = resp.read().decode("utf-8")

            # Reuse your existing parse_pgn logic directly!
            return parse_pgn(PGNRequest(pgn_text=pgn_text))


        # Match Chess.com URLs in any common format:
        # - /game/live/1234567890
        # - /game/daily/1234567890
        # - /live/game/1234567890
        # - /analysis/game/live/1234567890
        # - /game/1234567890
        chesscom_match = re.search(
            r"chess\.com/(?:analysis/)?(?:game/(live|daily)|(live|daily)/game|game)/(\d+)",
            url,
            re.IGNORECASE
        )
        if chesscom_match:
            import json
            game_type = (chesscom_match.group(1) or chesscom_match.group(2) or "live").lower()
            game_id = chesscom_match.group(3)
            api_url = f"https://www.chess.com/callback/{game_type}/game/{game_id}"
            req = urllib.request.Request(
                api_url,
                headers={"User-Agent": "ChessVision/1.0"}
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read().decode("utf-8"))

            game_data = data.get("game", {})
            pgn_text = game_data.get("pgn")

            game_data = data.get("game", {})
            move_list = game_data.get("moveList")

            if not move_list:
                return {
                    "valid": False,
                    "message": "Chess.com did not return move data for this game."
                }

            pgn_text = decode_chesscom_movelist(
                move_list=move_list,
                headers=game_data.get("pgnHeaders", {}),
                initial_setup=game_data.get("initialSetup", "")
            )

            return parse_pgn(PGNRequest(pgn_text=pgn_text))

            if not pgn_text:
                return {
                    "valid": False,
                    "message": "Chess.com did not return a PGN for this game. Try copying the PGN from Chess.com and pasting it in 'Enter game data'."
                }

            return parse_pgn(PGNRequest(pgn_text=pgn_text))

        if "chess.com" in url.lower():
            return {
                "valid": False,
                "message": "Please paste a full Chess.com game URL (e.g., https://www.chess.com/game/live/1234567890)."
            }

        return {
            "valid": False,
            "message": "Unsupported URL. Please paste a Lichess game link (e.g., https://lichess.org/xxxxxxxx)."
        }

    except Exception as error:
        return {
            "valid": False,
            "message": f"Failed to import game: {error}"
        }