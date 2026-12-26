# ♟ ChessVision

ChessVision is a local web-based chess game analyzer built with **FastAPI**, **Stockfish**, and **React (Vite)**. Import games via `.pgn` upload, Lichess/Chess.com URL, manual PGN paste, or the built-in sample game to get move-by-move engine evaluations, accuracy summaries, visual verdict badges, and an interactive Practice Mode.

---

## Features

* **Multiple Game Inputs**
  * Upload a `.pgn` file from your computer
  * Import public games directly from **Lichess** or **Chess.com** URLs
  * Paste raw PGN text manually
  * Load the built-in **Scholar's Mate** sample game
* **Full-Game Stockfish Analysis**
  * Batch analyzes the entire game in a single Stockfish session (`/api/analyze-game`)
  * Real-time vertical evaluation bar (White's perspective, auto-flips with board orientation)
  * Top 3 engine candidate moves with centipawn and mate-in-N scores
  * Green best-move arrow drawn directly on the board
* **Move Classifications & Accuracy Summary**
  * Custom inline SVG verdict icons floating on the moved piece: **Brilliant (`!!`)**, **Great (`!`)**, **Best**, **Excellent**, **Good**, **Inaccuracy (`?!`)**, **Mistake (`?`)**, **Miss**, and **Blunder (`??`)**
  * Plain-English explanations for each move verdict
  * Estimated accuracy percentage and verdict counts for both White and Black
* **Interactive Practice Mode**
  * Drag and drop **or** click-to-move any legal piece directly on the board to branch off and explore lines—no toggle button needed
  * Pauses main game analysis without resetting it
  * Runs live Stockfish evaluations on practice moves via `/api/analyze-position` (with best-move arrows and verdicts)
  * Auto-exits back to your exact game position when clicking **Exit Practice**, any move in the list, or playback controls
* **Replay UI & Customization**
  * Auto-scrolling horizontal **Move Slider** below the board (switches between game moves and practice branches)
  * Compact 2-pairs-per-row move list on the side
  * Last-move `from`/`to` square highlighting blended to match each board theme
  * 5 persistent board themes (**Classic Wood**, **Tournament Green**, **Dark Slate**, **Ocean Blue**, **Royal Purple**) saved in `localStorage`
  * Playback controls (First, Prev, Next, Last, Auto-play, Flip Board) and keyboard shortcuts (`←`, `→`, `Home`, `End`)

---

## Tech Stack

* **Backend:** Python, FastAPI, `python-chess`, Pydantic, Stockfish (UCI)
* **Frontend:** React, Vite, `react-chessboard`, `chess.js`

---

## Project Structure

```text
ChessVision/
├── backend/
│   ├── main.py                      # FastAPI server, PGN parsing, URL import & Stockfish endpoints
│   └── engines/
│       └── stockfish/
│           └── stockfish.exe        # Local Stockfish binary (Windows)
└── frontend/
    ├── index.html
    └── src/
        ├── main.jsx                 # React entry point
        ├── index.css                # Global reset & typography
        ├── App.jsx                  # Root layout (Navbar + Dashboard)
        ├── App.css                  # All component & layout styles
        └── components/
            ├── Navbar.jsx           # Top navigation bar
            ├── Dashboard.jsx        # Game input cards & PGN/URL handlers
            ├── AnalysisCard.jsx     # Reusable input option card
            ├── GameReplay.jsx       # Board, eval bar, move slider, Practice Mode & engine panel
            └── VerdictIcon.jsx      # Custom inline SVG move verdict badges
```

---

## Getting Started

### Prerequisites
* **Python 3.10+**
* **Node.js 18+** & npm
* **Stockfish** executable placed at `backend/engines/stockfish/stockfish.exe`

### 1. Start the Backend (FastAPI)

```powershell
cd backend
pip install fastapi uvicorn python-chess pydantic
uvicorn main:app --reload
```

The backend runs at `http://127.0.0.1:8000`.

### 2. Start the Frontend (React + Vite)

Open a second PowerShell terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`) in your browser.

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Health check confirming the backend is running |
| `POST` | `/api/validate-pgn` | Checks whether a PGN string contains a valid game |
| `POST` | `/api/parse-pgn` | Parses a PGN into headers and move-by-move FENs |
| `POST` | `/api/import-url` | Fetches and parses a public Lichess or Chess.com game |
| `POST` | `/api/analyze-position` | Analyzes a single FEN position with Stockfish (used by Practice Mode) |
| `POST` | `/api/analyze-game` | Batch analyzes all FENs in a game using one Stockfish session |

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `→` | Next move |
| `←` | Previous move |
| `Home` | Jump to starting position |
| `End` | Jump to final move |

---

## Planned Next Steps

* Dedicated single-position **FEN analysis** mode
* Expanding the navigation bar with additional features