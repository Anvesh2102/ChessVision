import { useState, useEffect } from 'react'
import { Chessboard } from 'react-chessboard'

function GameReplay({ gameData }) {
  const [currentPly, setCurrentPly] = useState(0)
  const [boardOrientation, setBoardOrientation] = useState('white')
  const [isPlaying, setIsPlaying] = useState(false)

  const totalPlies = gameData.moves.length
  const currentFen =
    currentPly === 0
      ? gameData.initial_fen
      : gameData.moves[currentPly - 1].fen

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

  // Reset state whenever a new game is loaded
  useEffect(() => {
    setCurrentPly(0)
    setIsPlaying(false)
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

  // Keyboard shortcuts (ArrowLeft, ArrowRight, Home, End)
  useEffect(() => {
    function handleKeyDown(event) {
      // Ignore keys when typing inside an input or textarea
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

  // Group moves into pairs: [{ number: 1, white: {...}, black: {...} }]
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
        {/* Chessboard */}
        <div className="board-wrapper">
          <Chessboard
            options={{
              position: currentFen,
              boardOrientation: boardOrientation,
              allowDragging: false,
              showAnimations: true,
              animationDurationInMs: 250,
              boardStyle: { width: '420px', height: '420px' },
            }}
          />

          <div className="replay-controls">
            <button onClick={goFirst} disabled={currentPly === 0} title="First move (Home)">
              ⏮
            </button>
            <button onClick={goPrev} disabled={currentPly === 0} title="Previous move (←)">
              ◀
            </button>
            <button onClick={togglePlay} title={isPlaying ? 'Pause' : 'Auto-play'}>
              {isPlaying ? '⏸' : '▶'}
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
            <button onClick={toggleOrientation} title="Flip board">
              🔄
            </button>
          </div>
        </div>

        {/* Paired Move List */}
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
      </div>
    </section>
  )
}

export default GameReplay