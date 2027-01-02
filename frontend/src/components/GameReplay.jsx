import { useState, useEffect, useRef } from 'react'
import { Chessboard } from 'react-chessboard'
import { Chess } from 'chess.js'
import VerdictIcon from './VerdictIcon'

const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'

// Each theme includes a soft, blended highlight color for the last-moved squares
const BOARD_THEMES = {
  classic: {
    label: 'Classic Wood',
    light: '#f0d9b5',
    dark: '#b58863',
    highlight: 'rgba(245, 200, 66, 0.45)', // Warm amber-gold
  },
  green: {
    label: 'Tournament Green',
    light: '#eeeed2',
    dark: '#769656',
    highlight: 'rgba(186, 202, 43, 0.50)', // Soft lime-yellow
  },
  slate: {
    label: 'Dark Slate',
    light: '#cbd5e1',
    dark: '#475569',
    highlight: 'rgba(56, 189, 248, 0.35)', // Cool sky blue
  },
  ocean: {
    label: 'Ocean Blue',
    light: '#dee3e6',
    dark: '#4b7399',
    highlight: 'rgba(94, 234, 212, 0.38)', // Soft aqua-teal
  },
  purple: {
    label: 'Royal Purple',
    light: '#e8dff5',
    dark: '#7c5cbf',
    highlight: 'rgba(216, 180, 254, 0.48)', // Light lavender
  },
}

// Formats a Stockfish evaluation into a readable string (e.g. "+1.25" or "M3")
function formatEvaluation(evalType, evalValue) {
  if (evalType === 'mate') {
    return evalValue > 0 ? `M${evalValue}` : `-M${Math.abs(evalValue)}`
  }
  const pawns = evalValue / 100
  return pawns > 0 ? `+${pawns.toFixed(2)}` : pawns.toFixed(2)
}

// Converts cp or mate into a single comparable numeric score (White's perspective)
function evalToScore(evalType, evalValue) {
  if (evalType === 'mate') {
    return evalValue > 0 ? 10000 - evalValue * 10 : -10000 - evalValue * 10
  }
  return evalValue
}

// Classifies a move and returns its badge label, CSS class, centipawn loss, and plain-English explanation
function classifyMove(move, prevAnalysis, currAnalysis) {
  if (!move || !prevAnalysis || !currAnalysis) return null

  const prevScore = evalToScore(prevAnalysis.eval_type, prevAnalysis.eval_value)
  const currScore = evalToScore(currAnalysis.eval_type, currAnalysis.eval_value)
  const isWhite = move.color === 'white'
  const rawLoss = isWhite ? prevScore - currScore : currScore - prevScore
  const loss = Math.max(0, rawLoss)

  const bestMove = prevAnalysis.best_move_san || prevAnalysis.best_move_uci
  const topMoves = prevAnalysis.top_moves || []
  const playedBest = prevAnalysis.best_move_uci === move.uci

  // Gap between the #1 and #2 candidate moves (used to spot Great / Brilliant shots)
  let onlyMoveGap = 0
  if (topMoves.length >= 2) {
    const s1 = evalToScore(topMoves[0].eval_type, topMoves[0].eval_value)
    const s2 = evalToScore(topMoves[1].eval_type, topMoves[1].eval_value)
    onlyMoveGap = Math.abs(s1 - s2)
  }

  // 1. Played the strongest move
  if (playedBest) {
    const isCheckOrCapture =
      move.san.includes('x') || move.san.includes('+') || move.san.includes('#')
    if (onlyMoveGap >= 180 && isCheckOrCapture && move.move_number >= 5) {
      return {
        label: 'Brilliant',
        cls: 'brilliant',
        loss: 0,
        explanation: `${move.san} is a decisive tactical shot — any other move is roughly ${(onlyMoveGap / 100).toFixed(1)} pawns worse.`,
      }
    }
    if (onlyMoveGap >= 120) {
      return {
        label: 'Great',
        cls: 'great',
        loss: 0,
        explanation: `${move.san} was the only move that held the position. The next best option drops roughly ${(onlyMoveGap / 100).toFixed(1)} pawns.`,
      }
    }
    return {
      label: 'Best',
      cls: 'best',
      loss: 0,
      explanation: `${move.san} is the strongest move in this position.`,
    }
  }

  // 2. Missed a big winning opportunity
  const prevAdv = isWhite ? prevScore : -prevScore
  const currAdv = isWhite ? currScore : -currScore
  if (prevAdv >= 150 && currAdv <= 50 && loss >= 150) {
    return {
      label: 'Miss',
      cls: 'miss',
      loss,
      explanation: `Missed a winning opportunity! Playing ${bestMove} instead of ${move.san} would have kept a strong advantage.`,
    }
  }

  // 3. Standard centipawn-loss tiers
  if (loss <= 25) {
    return {
      label: 'Excellent',
      cls: 'excellent',
      loss,
      explanation: `${move.san} is nearly as strong as ${bestMove}.`,
    }
  }
  if (loss <= 60) {
    return {
      label: 'Good',
      cls: 'good',
      loss,
      explanation: `${move.san} is a solid move, though ${bestMove} was slightly more precise.`,
    }
  }
  if (loss <= 120) {
    return {
      label: 'Inaccuracy',
      cls: 'inaccuracy',
      loss,
      explanation: `${move.san} loses a little edge (~${(loss / 100).toFixed(2)} pawns). Better was ${bestMove}.`,
    }
  }
  if (loss <= 250) {
    return {
      label: 'Mistake',
      cls: 'mistake',
      loss,
      explanation: `${move.san} drops about ${(loss / 100).toFixed(2)} pawns of advantage. ${bestMove} was much better.`,
    }
  }
  return {
    label: 'Blunder',
    cls: 'blunder',
    loss,
    explanation: `Major swing! ${move.san} gives up ~${(loss / 100).toFixed(2)} pawns. ${bestMove} was needed here.`,
  }
}

// Maps eval (White's perspective) to a smooth 4%–96% height for the vertical eval bar
function getEvalBarPercent(analysis) {
  if (!analysis) return 50
  if (analysis.eval_type === 'mate') {
    return analysis.eval_value > 0 ? 100 : 0
  }
  const pct = 50 + Math.tanh(analysis.eval_value / 400) * 45
  return Math.max(4, Math.min(96, pct))
}

// Computes estimated Accuracy % and move-verdict counts for both players
function computeGameSummary(gameData, analysisMap) {
  const initSide = () => ({
    totalMoves: 0,
    totalLoss: 0,
    counts: {
      brilliant: 0,
      great: 0,
      best: 0,
      excellent: 0,
      good: 0,
      inaccuracy: 0,
      mistake: 0,
      miss: 0,
      blunder: 0,
    },
  })

  const stats = { white: initSide(), black: initSide() }

  gameData.moves.forEach((move, idx) => {
    const prevFen = idx === 0 ? gameData.initial_fen : gameData.moves[idx - 1].fen
    const verdict = classifyMove(move, analysisMap[prevFen], analysisMap[move.fen])
    if (!verdict) return

    const side = stats[move.color]
    side.totalMoves += 1
    // Cap per-move loss so one mate blunder doesn't crush the entire average to 0%
    side.totalLoss += Math.min(verdict.loss, 500)
    side.counts[verdict.cls] += 1
  })

  const toAccuracy = (side) => {
    if (side.totalMoves === 0) return null
    const acpl = side.totalLoss / side.totalMoves
    const acc = 103.1668 * Math.exp(-0.04354 * acpl) - 3.1669
    return Math.max(0, Math.min(100, acc)).toFixed(1)
  }

  return {
    white: { ...stats.white, accuracy: toAccuracy(stats.white) },
    black: { ...stats.black, accuracy: toAccuracy(stats.black) },
  }
}

// Calculates { left, top } in % for the top-right corner of a destination square (e.g. "e4")
function getSquareBadgePos(uci, orientation) {
  if (!uci || uci.length < 4) return null
  const dest = uci.slice(2, 4)
  const fileIdx = dest.charCodeAt(0) - 97 // a=0 .. h=7
  const rankIdx = parseInt(dest[1], 10) - 1 // 1=0 .. 8=7

  const col = orientation === 'white' ? fileIdx : 7 - fileIdx
  const row = orientation === 'white' ? 7 - rankIdx : rankIdx

  return {
    left: `${(col + 1) * 12.5}%`,
    top: `${row * 12.5}%`,
  }
}

function GameReplay({ gameData }) {
  const [currentPly, setCurrentPly] = useState(0)
  const [boardOrientation, setBoardOrientation] = useState('white')
  const [isPlaying, setIsPlaying] = useState(false)
  const [boardTheme, setBoardTheme] = useState(
    () => localStorage.getItem('chessvision_board_theme') || 'classic'
  )

  // Cached full-game analysis map: { [fen]: analysisData }
  const [analysisMap, setAnalysisMap] = useState({})
  const [isAnalyzingGame, setIsAnalyzingGame] = useState(false)
  const [analysisError, setAnalysisError] = useState('')

  // Practice mode state: branches off currentFen without clearing analysisMap
  const [practiceMoves, setPracticeMoves] = useState([]) // [{ san, fen, color, from, to }]
  const [isPracticing, setIsPracticing] = useState(false)
  const [practiceFen, setPracticeFen] = useState(null)

  // Separate cache for practice-mode positions so the main game's analysisMap stays untouched
  const [practiceAnalysisMap, setPracticeAnalysisMap] = useState({})
  const [isAnalyzingPractice, setIsAnalyzingPractice] = useState(false)

  // Click-to-move selection state (works alongside drag-and-drop)
  const [selectedSquare, setSelectedSquare] = useState(null)

  const sliderRef = useRef(null)
  const activeChipRef = useRef(null)

  const activeTheme = BOARD_THEMES[boardTheme] || BOARD_THEMES.classic
  const totalPlies = gameData.moves.length
  const currentMove = currentPly > 0 ? gameData.moves[currentPly - 1] : null
  const currentFen = currentPly === 0 ? gameData.initial_fen : currentMove.fen

  const displayedFen = isPracticing && practiceFen ? practiceFen : currentFen

  // Clears practice branch and returns to the exact game position
  const exitPractice = () => {
    setIsPracticing(false)
    setPracticeMoves([])
    setPracticeFen(null)
    setPracticeAnalysisMap({})
    setIsAnalyzingPractice(false)
    setSelectedSquare(null)
  }

  // Shared helper used by both drag-and-drop and click-to-move
  const makePracticeMove = (sourceSquare, targetSquare) => {
    const baseFen = isPracticing && practiceFen ? practiceFen : currentFen
    const chess = new Chess(baseFen)

    try {
      const move = chess.move({
        from: sourceSquare,
        to: targetSquare,
        promotion: 'q',
      })
      if (!move) return false

      const nextFen = chess.fen()
      const moveColor = move.color === 'w' ? 'white' : 'black'
      const moveNumber = Math.floor((currentPly + practiceMoves.length) / 2) + 1

      setIsPlaying(false)
      setIsPracticing(true)
      setPracticeFen(nextFen)
      setSelectedSquare(null)
      setPracticeMoves((prev) => [
        ...prev,
        {
          san: move.san,
          uci: `${move.from}${move.to}${move.promotion || ''}`,
          fen: nextFen,
          color: moveColor,
          move_number: moveNumber,
          from: move.from,
          to: move.to,
        },
      ])
      return true
    } catch {
      return false
    }
  }

  // Drag-and-drop handler
  const handlePieceDrop = ({ sourceSquare, targetSquare }) => {
    if (!targetSquare) return false
    return makePracticeMove(sourceSquare, targetSquare)
  }

  // Click-to-move handler
  const handleSquareClick = ({ square }) => {
    const baseFen = isPracticing && practiceFen ? practiceFen : currentFen
    const chess = new Chess(baseFen)

    // 1. No piece selected yet: select the clicked square if it holds a piece of the side to move
    if (!selectedSquare) {
      const piece = chess.get(square)
      if (piece && piece.color === chess.turn()) {
        setSelectedSquare(square)
      }
      return
    }

    // 2. Clicked the same square again: deselect
    if (selectedSquare === square) {
      setSelectedSquare(null)
      return
    }

    // 3. Try moving from selectedSquare -> clicked square
    const moved = makePracticeMove(selectedSquare, square)
    if (!moved) {
      // If it wasn't a legal move, allow switching selection to another own piece
      const piece = chess.get(square)
      setSelectedSquare(piece && piece.color === chess.turn() ? square : null)
    }
  }

  // Highlight "from" and "to" squares of the latest move (game or practice) using the active theme's blend color
  const lastMoveHighlightStyles = {}
  if (isPracticing && practiceMoves.length > 0) {
    const lastPractice = practiceMoves[practiceMoves.length - 1]
    lastMoveHighlightStyles[lastPractice.from] = { backgroundColor: activeTheme.highlight }
    lastMoveHighlightStyles[lastPractice.to] = { backgroundColor: activeTheme.highlight }
  } else if (!isPracticing && currentMove?.uci && currentMove.uci.length >= 4) {
    const fromSq = currentMove.uci.slice(0, 2)
    const toSq = currentMove.uci.slice(2, 4)
    lastMoveHighlightStyles[fromSq] = { backgroundColor: activeTheme.highlight }
    lastMoveHighlightStyles[toSq] = { backgroundColor: activeTheme.highlight }
  }

  // Highlight the currently selected square for click-to-move
  if (selectedSquare) {
    lastMoveHighlightStyles[selectedSquare] = {
      backgroundColor: activeTheme.highlight,
      boxShadow: 'inset 0 0 0 3px #22c55e',
    }
  }

  const prevFen =
    currentPly === 0
      ? null
      : currentPly === 1
      ? gameData.initial_fen
      : gameData.moves[currentPly - 2].fen

  // Determine which move, previous analysis, and current analysis are active
  const lastPracticeMove =
    isPracticing && practiceMoves.length > 0
      ? practiceMoves[practiceMoves.length - 1]
      : null

  const activePrevAnalysis = isPracticing
    ? practiceMoves.length === 1
      ? analysisMap[currentFen] // First practice move branches directly off the game's currentFen
      : practiceAnalysisMap[practiceMoves[practiceMoves.length - 2].fen]
    : prevFen
    ? analysisMap[prevFen]
    : null

  const analysis = isPracticing
    ? practiceAnalysisMap[practiceFen] || null
    : analysisMap[currentFen] || null

  const activeMove = isPracticing ? lastPracticeMove : currentMove

  const moveClass =
    activeMove && activePrevAnalysis && analysis
      ? classifyMove(activeMove, activePrevAnalysis, analysis)
      : null

  const badgePos =
    activeMove && moveClass
      ? getSquareBadgePos(activeMove.uci, boardOrientation)
      : null

  const evalBarPct = getEvalBarPercent(analysis)
  const whiteTop = boardOrientation === 'black'
  const summary =
    !isAnalyzingGame && Object.keys(analysisMap).length > 0
      ? computeGameSummary(gameData, analysisMap)
      : null

  // Navigation handlers
  const handleThemeChange = (e) => {
    setBoardTheme(e.target.value)
    localStorage.setItem('chessvision_board_theme', e.target.value)
  }
  const goFirst = () => {
    exitPractice()
    setIsPlaying(false)
    setCurrentPly(0)
  }
  const goPrev = () => {
    exitPractice()
    setIsPlaying(false)
    setCurrentPly((p) => Math.max(0, p - 1))
  }
  const goNext = () => {
    exitPractice()
    setCurrentPly((p) => Math.min(totalPlies, p + 1))
  }
  const goLast = () => {
    exitPractice()
    setIsPlaying(false)
    setCurrentPly(totalPlies)
  }
  const toggleOrientation = () =>
    setBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'))
  const togglePlay = () => {
    if (currentPly >= totalPlies) {
      setCurrentPly(0)
      setIsPlaying(true)
    } else {
      setIsPlaying((prev) => !prev)
    }
  }

  // Analyze the entire game once whenever a new game is loaded
  useEffect(() => {
    setCurrentPly(0)
    exitPractice()
    setIsPlaying(false)
    setAnalysisMap({})
    setAnalysisError('')

    const controller = new AbortController()
    let active = true

    async function analyzeFullGame() {
      setIsAnalyzingGame(true)
      const allFens = [
        gameData.initial_fen,
        ...gameData.moves.map((m) => m.fen),
      ]

      try {
        const response = await fetch(`${API_BASE}/api/analyze-game`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fens: allFens, depth: 10 }),
          signal: controller.signal,
        })

        if (!response.ok) {
          throw new Error(`Server returned HTTP ${response.status}`)
        }

        const data = await response.json()
        if (!active) return

        if (!data.success) {
          setAnalysisError(data.message || 'Full game analysis failed.')
          return
        }
        setAnalysisMap(data.analyses || {})
      } catch (error) {
        if (error.name === 'AbortError' || !active) return
        console.error('Batch Engine API Error:', error)
        setAnalysisError(error.message || 'Unable to reach Stockfish backend.')
      } finally {
        if (active) setIsAnalyzingGame(false)
      }
    }

    analyzeFullGame()
    return () => {
      active = false
      controller.abort()
    }
  }, [gameData])

  // Analyze the current practice position using /api/analyze-position (without affecting analysisMap)
  useEffect(() => {
    if (!isPracticing || !practiceFen) return
    if (practiceAnalysisMap[practiceFen]) return // Already cached

    const controller = new AbortController()
    let active = true

    async function analyzePracticePosition() {
      setIsAnalyzingPractice(true)
      try {
        const response = await fetch(`${API_BASE}/api/analyze-position`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fen: practiceFen, depth: 10 }),
          signal: controller.signal,
        })

        if (!response.ok) return
        const data = await response.json()
        if (!active || !data.success) return

        setPracticeAnalysisMap((prev) => ({
          ...prev,
          [practiceFen]: data,
        }))
      } catch (err) {
        if (err.name === 'AbortError' || !active) return
        console.error('Practice Engine API Error:', err)
      } finally {
        if (active) setIsAnalyzingPractice(false)
      }
    }

    analyzePracticePosition()
    return () => {
      active = false
      controller.abort()
    }
  }, [isPracticing, practiceFen, practiceAnalysisMap])



  // Auto-play timer: advances one ply per second
  useEffect(() => {
    if (!isPlaying) return
    const timer = setInterval(() => {
      setCurrentPly((prev) => {
        if (prev >= totalPlies) {
          setIsPlaying(false)
          return prev
        }
        return prev + 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [isPlaying, totalPlies])

  // Keyboard shortcuts: Left/Right arrows, Home, End
  useEffect(() => {
    function handleKeyDown(event) {
      const tag = event.target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return

      if (event.key === 'ArrowRight') {
        event.preventDefault()
        exitPractice()
        setIsPlaying(false)
        setCurrentPly((p) => Math.min(totalPlies, p + 1))
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        exitPractice()
        setIsPlaying(false)
        setCurrentPly((p) => Math.max(0, p - 1))
      } else if (event.key === 'Home') {
        event.preventDefault()
        exitPractice()
        setIsPlaying(false)
        setCurrentPly(0)
      } else if (event.key === 'End') {
        event.preventDefault()
        exitPractice()
        setIsPlaying(false)
        setCurrentPly(totalPlies)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [totalPlies])

  // Auto-scroll the move slider whenever currentPly, practiceMoves, or isPracticing changes
  useEffect(() => {
    if (activeChipRef.current) {
      activeChipRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      })
    }
  }, [currentPly, practiceMoves, isPracticing])

  // Green arrow showing the best move on the board
  const boardArrows =
    analysis?.best_move_uci && analysis.best_move_uci.length >= 4
      ? [
          {
            startSquare: analysis.best_move_uci.slice(0, 2),
            endSquare: analysis.best_move_uci.slice(2, 4),
            color: '#22c55e',
          },
        ]
      : []

  // Group moves into pairs so each row shows "1. e4 e5"
  const movePairs = []
  for (let i = 0; i < gameData.moves.length; i += 2) {
    movePairs.push({
      number: gameData.moves[i].move_number,
      white: gameData.moves[i],
      black: gameData.moves[i + 1] || null,
    })
  }

  return (
    <section className="replay-section">
      {/* Header: Players, Board Theme selector, Result */}
      <div className="replay-header">
        <h2>
          {gameData.headers.white} vs {gameData.headers.black}
        </h2>
        <div className="replay-header-right">
          <select
            className="theme-select"
            value={boardTheme}
            onChange={handleThemeChange}
            title="Board theme"
          >
            {Object.entries(BOARD_THEMES).map(([key, theme]) => (
              <option key={key} value={key}>
                {theme.label}
              </option>
            ))}
          </select>
          <span className="replay-result">{gameData.headers.result}</span>
        </div>
      </div>

      {/* Game Accuracy Summary strip */}
      {summary && (
        <div className="game-summary">
          <h3>Game Accuracy Summary</h3>
          <div className="summary-grid">
            {['white', 'black'].map((color) => {
              const s = summary[color]
              const playerName =
                color === 'white'
                  ? gameData.headers.white
                  : gameData.headers.black
              return (
                <div key={color} className="summary-card">
                  <div className="summary-card-header">
                    <span className={`color-dot ${color}`} />
                    <span className="summary-player">{playerName}</span>
                    <span className="summary-accuracy">
                      {s.accuracy !== null ? `${s.accuracy}%` : '—'}
                    </span>
                  </div>
                  <div className="summary-counts">
                    <span className="count-pill brilliant">Brill: {s.counts.brilliant}</span>
                    <span className="count-pill great">Great: {s.counts.great}</span>
                    <span className="count-pill best">Best: {s.counts.best}</span>
                    <span className="count-pill excellent">Exc: {s.counts.excellent}</span>
                    <span className="count-pill good">Good: {s.counts.good}</span>
                    <span className="count-pill inaccuracy">Inacc: {s.counts.inaccuracy}</span>
                    <span className="count-pill mistake">Mist: {s.counts.mistake}</span>
                    <span className="count-pill miss">Miss: {s.counts.miss}</span>
                    <span className="count-pill blunder">Blund: {s.counts.blunder}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="replay-layout">
        {/* Left: Eval Bar + Chessboard + Move Slider + Playback Controls */}
        <div className="board-wrapper">
          <div className="board-with-eval">
            <div
              className={`eval-bar ${whiteTop ? 'flipped' : ''}`}
              title={
                analysis
                  ? `Evaluation: ${formatEvaluation(analysis.eval_type, analysis.eval_value)}`
                  : 'Waiting for analysis...'
              }
            >
              <div className="eval-bar-white" style={{ height: `${evalBarPct}%` }} />
              <span className="eval-bar-label">
                {analysis ? formatEvaluation(analysis.eval_type, analysis.eval_value) : '0.00'}
              </span>
            </div>

            <div className="board-stage">
              <Chessboard
                options={{
                  position: displayedFen,
                  boardOrientation,
                  allowDragging: true,
                  onPieceDrop: handlePieceDrop,
                  onSquareClick: handleSquareClick,
                  showAnimations: true,
                  animationDurationInMs: 250,
                  arrows: boardArrows,
                  squareStyles: lastMoveHighlightStyles,
                  boardStyle: { width: '420px', height: '420px' },
                  lightSquareStyle: { backgroundColor: activeTheme.light },
                  darkSquareStyle: { backgroundColor: activeTheme.dark },
                }}
              />

              {moveClass && badgePos && (
                <div
                  className="square-verdict-badge"
                  style={{ left: badgePos.left, top: badgePos.top }}
                  title={moveClass.label}
                >
                  <VerdictIcon type={moveClass.cls} size={26} title={moveClass.label} />
                </div>
              )}
            </div>
          </div>

          {/* Auto-scrolling Move Slider (switches to practice moves when dragging pieces) */}
          <div className={`move-slider ${isPracticing ? 'practice-active' : ''}`} ref={sliderRef}>
            {isPracticing ? (
              <>
                <button
                  className="slider-chip exit-chip"
                  onClick={exitPractice}
                  title="Return to original game position"
                >
                  ↩ Exit Practice
                </button>
                {practiceMoves.map((pm, idx) => (
                  <button
                    key={idx}
                    ref={idx === practiceMoves.length - 1 ? activeChipRef : null}
                    className={`slider-chip practice ${
                      idx === practiceMoves.length - 1 ? 'active' : ''
                    }`}
                    onClick={() => {
                      setPracticeFen(pm.fen)
                      setPracticeMoves((prev) => prev.slice(0, idx + 1))
                    }}
                  >
                    {pm.san}
                  </button>
                ))}
              </>
            ) : (
              gameData.moves.map((m) => (
                <button
                  key={m.ply}
                  ref={currentPly === m.ply ? activeChipRef : null}
                  className={`slider-chip ${currentPly === m.ply ? 'active' : ''}`}
                  onClick={() => {
                    exitPractice()
                    setIsPlaying(false)
                    setCurrentPly(m.ply)
                  }}
                >
                  {m.color === 'white' ? `${m.move_number}. ` : ''}
                  {m.san}
                </button>
              ))
            )}
          </div>

          <div className="replay-controls">
            <button onClick={goFirst} disabled={currentPly === 0} title="First move (Home)">⏮</button>
            <button onClick={goPrev} disabled={currentPly === 0} title="Previous move (←)">◀</button>
            <span className="ply-indicator">{currentPly} / {totalPlies}</span>
            <button onClick={goNext} disabled={currentPly === totalPlies} title="Next move (→)">▶</button>
            <button onClick={goLast} disabled={currentPly === totalPlies} title="Last move (End)">⏭</button>
            <button onClick={togglePlay} title={isPlaying ? 'Pause' : 'Auto-play'}>
              {isPlaying ? '⏸' : '▶'}
            </button>
            <button onClick={toggleOrientation} title="Flip board">🔄</button>
          </div>
        </div>

        {/* Right Sidebar: Paired Move List + Evaluation Details */}
        <div className="replay-sidebar">
          <div className="move-list">
            <h3>Moves</h3>
            <div className="move-pairs">
              {movePairs.map((pair) => (
                <div key={pair.number} className="move-row">
                  <span className="move-num">{pair.number}.</span>
                  <button
                    className={`move-btn ${currentPly === pair.white.ply ? 'active' : ''}`}
                    onClick={() => {
                      exitPractice()
                      setIsPlaying(false)
                      setCurrentPly(pair.white.ply)
                    }}
                  >
                    {pair.white.san}
                  </button>
                  {pair.black ? (
                    <button
                      className={`move-btn ${currentPly === pair.black.ply ? 'active' : ''}`}
                      onClick={() => {
                        exitPractice()
                        setIsPlaying(false)
                        setCurrentPly(pair.black.ply)
                      }}
                    >
                      {pair.black.san}
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </div>
          </div>

          {analysisError && (
            <div className="engine-box error">
              <p>⚠️ {analysisError}</p>
            </div>
          )}

          {isAnalyzingGame && !analysis && (
            <div className="engine-box analyzing">
              <p>Analyzing full game ({totalPlies} moves) with Stockfish...</p>
            </div>
          )}

          {isPracticing && isAnalyzingPractice && !analysis && (
            <div className="engine-box analyzing">
              <p>Evaluating practice move...</p>
            </div>
          )}

          {analysis && (
            <div className="engine-box column">
              {activeMove && moveClass && (
                <div className={`move-verdict ${moveClass.cls}`}>
                  <span className="verdict-move">
                    <VerdictIcon type={moveClass.cls} size={20} title={moveClass.label} />
                    {activeMove.move_number}.{activeMove.color === 'black' ? '..' : ''} {activeMove.san}
                  </span>
                  <span className="verdict-badge">{moveClass.label}</span>
                </div>
              )}

              {moveClass?.explanation && (
                <p className="verdict-explanation">{moveClass.explanation}</p>
              )}

              <div className="engine-summary">
                <div className="engine-score">
                  {formatEvaluation(analysis.eval_type, analysis.eval_value)}
                </div>
                <div className="engine-details">
                  <p>
                    <strong>Best Move:</strong> {analysis.best_move_san || 'Game Over'}
                  </p>
                  <p className="engine-meta">
                    Depth {analysis.depth} (White&apos;s perspective)
                  </p>
                </div>
              </div>

              {analysis.top_moves && analysis.top_moves.length > 0 && (
                <div className="top-moves-list">
                  <h4>Top Engine Moves</h4>
                  {analysis.top_moves.map((m) => (
                    <div
                      key={m.rank}
                      className={`top-move-row ${m.rank === 1 ? 'best' : ''}`}
                    >
                      <span className="rank-badge">#{m.rank}</span>
                      <span className="rank-san">{m.san}</span>
                      <span className="rank-eval">
                        {formatEvaluation(m.eval_type, m.eval_value)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

export default GameReplay