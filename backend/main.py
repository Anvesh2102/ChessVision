import io
import chess.pgn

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