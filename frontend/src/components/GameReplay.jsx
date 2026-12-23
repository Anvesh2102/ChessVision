import { useState, useEffect } from 'react'
import { Chessboard } from 'react-chessboard'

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

  if (prevAnalysis.best_move_uci === move.uci) {
    return { label: 'Best', cls: 'best', icon: '★', loss: 0 }
  }

  const prevScore = evalToScore(prevAnalysis.eval_type, prevAnalysis.eval_value)
  const currScore = evalToScore(currAnalysis.eval_type, currAnalysis.eval_value)
  const rawLoss =
    move.color === 'white' ? prevScore - currScore : currScore - prevScore
  const loss = Math.max(0, rawLoss)

  if (loss <= 25) return { label: 'Excellent', cls: 'excellent', icon: '✓', loss }
  if (loss <= 60) return { label: 'Good', cls: 'good', icon: '●', loss }
  if (loss <= 120) return { label: 'Inaccuracy', cls: 'inaccuracy', icon: '?!', loss }
  if (loss <= 250) return { label: 'Mistake', cls: 'mistake', icon: '?', loss }
  return { label: 'Blunder', cls: 'blunder', icon: '??', loss }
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

function GameReplay({ gameData }) {
  const [currentPly, setCurrentPly] = useState(0)
  const [boardOrientation, setBoardOrientation] = useState('white')
  const [isPlaying, setIsPlaying] = useState(false)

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
        <span className="replay-result">{gameData.headers.result}</span>
      </div>

      <div className="replay-layout">
        {/* Left: Chessboard + Controls */}
        <div className="board-wrapper">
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
              }}
            />

            {moveClass && badgePos && (
              <div
                className={`square-verdict-badge ${moveClass.cls}`}
                style={{ left: badgePos.left, top: badgePos.top }}
                title={moveClass.label}
              >
                {moveClass.icon}
              </div>
            )}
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
                    {currentMove.move_number}.
                    {currentMove.color === 'black' ? '..' : ''} {currentMove.san}
                  </span>
                  <span className="verdict-badge">{moveClass.label}</span>
                </div>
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