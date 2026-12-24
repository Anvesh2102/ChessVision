import { useState, useEffect } from 'react'
import { Chessboard } from 'react-chessboard'
import VerdictIcon from './VerdictIcon'

function formatEvaluation(evalType, evalValue) {
  if (evalType === 'mate') {
    return evalValue > 0 ? `M${evalValue}` : `-M${Math.abs(evalValue)}`
  }
  const pawns = evalValue / 100
  return pawns > 0 ? `+${pawns.toFixed(2)}` : pawns.toFixed(2)
}

function evalToScore(evalType, evalValue) {
  if (evalType === 'mate') {
    return evalValue > 0 ? 10000 - evalValue * 10 : -10000 - evalValue * 10
  }
  return evalValue
}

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

  // Gap between Stockfish's #1 and #2 moves (from the mover's perspective)
  let onlyMoveGap = 0
  if (topMoves.length >= 2) {
    const s1 = evalToScore(topMoves[0].eval_type, topMoves[0].eval_value)
    const s2 = evalToScore(topMoves[1].eval_type, topMoves[1].eval_value)
    onlyMoveGap = Math.abs(s1 - s2)
  }

  // 1. Played the best move
  if (playedBest) {
    const isCheckOrCapture = move.san.includes('x') || move.san.includes('+') || move.san.includes('#')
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

  // 2. Check for a missed winning chance ("Miss")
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
  
// Maps eval (White's perspective) to a 0–100% height for White's portion of the eval bar
function getEvalBarPercent(analysis) {
  if (!analysis) return 50
  if (analysis.eval_type === 'mate') {
    return analysis.eval_value > 0 ? 100 : 0
  }
  const cp = analysis.eval_value
  const pct = 50 + Math.tanh(cp / 400) * 45
  return Math.max(4, Math.min(96, pct))
}

// Computes Accuracy % and move-verdict counts for both players from analysisMap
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
    const prevAnalysis = analysisMap[prevFen]
    const currAnalysis = analysisMap[move.fen]
    const verdict = classifyMove(move, prevAnalysis, currAnalysis)
    if (!verdict) return

    const side = stats[move.color]
    side.totalMoves += 1
    // Cap individual move loss so a single mate blunder doesn't crush the average to 0%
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

// Returns { left, top } in % for the top-right corner of a square (e.g. "e4")
function getSquareBadgePos(uci, orientation) {
  if (!uci || uci.length < 4) return null
  const dest = uci.slice(2, 4) // e.g. "e4"
  const fileIdx = dest.charCodeAt(0) - 97 // a=0 .. h=7
  const rankIdx = parseInt(dest[1], 10) - 1 // 1=0 .. 8=7

  const col = orientation === 'white' ? fileIdx : 7 - fileIdx
  const row = orientation === 'white' ? 7 - rankIdx : rankIdx

  return {
    left: `${(col + 1) * 12.5}%`,
    top: `${row * 12.5}%`,
  }
}

const BOARD_THEMES = {
  classic: {
    label: 'Classic Wood',
    light: '#f0d9b5',
    dark: '#b58863',
  },
  green: {
    label: 'Tournament Green',
    light: '#eeeed2',
    dark: '#769656',
  },
  slate: {
    label: 'Dark Slate',
    light: '#cbd5e1',
    dark: '#475569',
  },
  ocean: {
    label: 'Ocean Blue',
    light: '#dee3e6',
    dark: '#4b7399',
  },
  purple: {
    label: 'Royal Purple',
    light: '#e8dff5',
    dark: '#7c5cbf',
  },
}


function GameReplay({ gameData }) {
  const [currentPly, setCurrentPly] = useState(0)
  const [boardOrientation, setBoardOrientation] = useState('white')
  const [isPlaying, setIsPlaying] = useState(false)

  const [boardTheme, setBoardTheme] = useState(
    () => localStorage.getItem('chessvision_board_theme') || 'classic'
  )

  const activeTheme = BOARD_THEMES[boardTheme] || BOARD_THEMES.classic

  const handleThemeChange = (e) => {
    const next = e.target.value
    setBoardTheme(next)
    localStorage.setItem('chessvision_board_theme', next)
  }

  // Full-game Stockfish analysis map: { [fen]: analysisData }
  const [analysisMap, setAnalysisMap] = useState({})
  const [isAnalyzingGame, setIsAnalyzingGame] = useState(false)
  const [analysisError, setAnalysisError] = useState('')

  const totalPlies = gameData.moves.length
  const currentMove = currentPly > 0 ? gameData.moves[currentPly - 1] : null
  const currentFen =
    currentPly === 0 ? gameData.initial_fen : currentMove.fen
  const prevFen =
    currentPly === 0
      ? null
      : currentPly === 1
      ? gameData.initial_fen
      : gameData.moves[currentPly - 2].fen

  const analysis = analysisMap[currentFen] || null
  const moveClass =
    currentMove && prevFen
      ? classifyMove(currentMove, analysisMap[prevFen], analysis)
      : null

  const badgePos =
    currentMove && moveClass
      ? getSquareBadgePos(currentMove.uci, boardOrientation)
      : null

  const evalBarPct = getEvalBarPercent(analysis)
  const whiteTop = boardOrientation === 'black'
  const summary =
    !isAnalyzingGame && Object.keys(analysisMap).length > 0
      ? computeGameSummary(gameData, analysisMap)
      : null

  const goFirst = () => {
    setIsPlaying(false)
    setCurrentPly(0)
  }
  const goPrev = () => {
    setIsPlaying(false)
    setCurrentPly((p) => Math.max(0, p - 1))
  }
  const goNext = () => setCurrentPly((p) => Math.min(totalPlies, p + 1))
  const goLast = () => {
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

  // Analyze the ENTIRE game once when a new game loads
  useEffect(() => {
    setCurrentPly(0)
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
        const response = await fetch(
          'http://127.0.0.1:8000/api/analyze-game',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              fens: allFens,
              depth: 10,
            }),
            signal: controller.signal,
          }
        )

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

  // Auto-play timer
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

  // Keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(event) {
      const tag = event.target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return

      if (event.key === 'ArrowRight') {
        event.preventDefault()
        setIsPlaying(false)
        setCurrentPly((p) => Math.min(totalPlies, p + 1))
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setIsPlaying(false)
        setCurrentPly((p) => Math.max(0, p - 1))
      } else if (event.key === 'Home') {
        event.preventDefault()
        setIsPlaying(false)
        setCurrentPly(0)
      } else if (event.key === 'End') {
        event.preventDefault()
        setIsPlaying(false)
        setCurrentPly(totalPlies)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [totalPlies])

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
                    <span className="count-pill brilliant">
                      Brill: {s.counts.brilliant}
                    </span>
                    <span className="count-pill great">
                      Great: {s.counts.great}
                    </span>
                    <span className="count-pill best">Best: {s.counts.best}</span>
                    <span className="count-pill excellent">
                      Exc: {s.counts.excellent}
                    </span>
                    <span className="count-pill good">Good: {s.counts.good}</span>
                    <span className="count-pill inaccuracy">
                      Inacc: {s.counts.inaccuracy}
                    </span>
                    <span className="count-pill mistake">
                      Mist: {s.counts.mistake}
                    </span>
                    <span className="count-pill miss">Miss: {s.counts.miss}</span>
                    <span className="count-pill blunder">
                      Blund: {s.counts.blunder}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="replay-layout">
        {/* Left: Eval Bar + Chessboard + Controls */}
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
              <div
                className="eval-bar-white"
                style={{ height: `${evalBarPct}%` }}
              />
              <span className="eval-bar-label">
                {analysis
                  ? formatEvaluation(analysis.eval_type, analysis.eval_value)
                  : '0.00'}
              </span>
            </div>

            <div className="board-stage">
              <Chessboard
                options={{
                  position: currentFen,
                  boardOrientation: boardOrientation,
                  allowDragging: false,
                  showAnimations: true,
                  animationDurationInMs: 250,
                  arrows: boardArrows,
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
                  <VerdictIcon
                    type={moveClass.cls}
                    size={26}
                    title={moveClass.label}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="replay-controls">
            <button onClick={goFirst} disabled={currentPly === 0} title="First move (Home)">
              ⏮
            </button>
            <button onClick={goPrev} disabled={currentPly === 0} title="Previous move (←)">
              ◀
            </button>
            <span className="ply-indicator">
              {currentPly} / {totalPlies}
            </span>
            <button onClick={goNext} disabled={currentPly === totalPlies} title="Next move (→)">
              ▶
            </button>
            <button onClick={goLast} disabled={currentPly === totalPlies} title="Last move (End)">
              ⏭
            </button>
            <button onClick={togglePlay} title={isPlaying ? 'Pause' : 'Auto-play'}>
              {isPlaying ? '⏸' : '▶'}
            </button>
            <button onClick={toggleOrientation} title="Flip board">
              🔄
            </button>
          </div>
        </div>

        {/* Right: Balanced Sidebar (Moves on top, Engine Box anchored below) */}
        <div className="replay-sidebar">
          <div className="move-list">
            <h3>Moves</h3>
            <div className="move-pairs">
              {movePairs.map((pair) => (
                <div key={pair.number} className="move-row">
                  <span className="move-num">{pair.number}.</span>
                  <button
                    className={`move-btn ${
                      currentPly === pair.white.ply ? 'active' : ''
                    }`}
                    onClick={() => {
                      setIsPlaying(false)
                      setCurrentPly(pair.white.ply)
                    }}
                  >
                    {pair.white.san}
                  </button>
                  {pair.black ? (
                    <button
                      className={`move-btn ${
                        currentPly === pair.black.ply ? 'active' : ''
                      }`}
                      onClick={() => {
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

          {analysis && (
            <div className="engine-box column">
              {currentMove && moveClass && (
                <div className={`move-verdict ${moveClass.cls}`}>
                  <span className="verdict-move">
                    <VerdictIcon
                      type={moveClass.cls}
                      size={20}
                      title={moveClass.label}
                    />
                    {currentMove.move_number}.
                    {currentMove.color === 'black' ? '..' : ''} {currentMove.san}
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
                    <strong>Best Move:</strong>{' '}
                    {analysis.best_move_san || 'Game Over'}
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