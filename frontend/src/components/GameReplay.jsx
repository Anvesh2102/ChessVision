import { useState } from 'react'
import { Chessboard } from 'react-chessboard'

function GameReplay({ gameData }) {
  const [currentPly, setCurrentPly] = useState(0)
  const [boardOrientation, setBoardOrientation] = useState('white')
  const toggleOrientation = () =>
    setBoardOrientation((prev) => (prev === 'white' ? 'black' : 'white'))
  const totalPlies = gameData.moves.length
  const currentFen =
    currentPly === 0
      ? gameData.initial_fen
      : gameData.moves[currentPly - 1].fen

  const goFirst = () => setCurrentPly(0)
  const goPrev = () => setCurrentPly((p) => Math.max(0, p - 1))
  const goNext = () => setCurrentPly((p) => Math.min(totalPlies, p + 1))
  const goLast = () => setCurrentPly(totalPlies)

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
                showAnimation: true,
                animationDurationInMs: 250,
                boardStyle: {
                    width: '420px',
                    height: '420px',
                }
            }}
          />

          <div className="replay-controls">
            <button onClick={goFirst} disabled={currentPly === 0}>
              ⏮
            </button>
            <button onClick={goPrev} disabled={currentPly === 0}>
              ◀
            </button>
            <span className="ply-indicator">
              {currentPly} / {totalPlies}
            </span>
            <button onClick={goNext} disabled={currentPly === totalPlies}>
              ▶
            </button>
            <button onClick={goLast} disabled={currentPly === totalPlies}>
              ⏭
            </button>
            <button onClick={toggleOrientation} title="Flip Board">
                🔄
                </button>
          </div>
        </div>

        {/* Clickable Move List */}
        <div className="move-list">
          <h3>Moves</h3>
          <div className="moves-grid">
            {gameData.moves.map((move) => (
              <button
                key={move.ply}
                className={`move-btn ${
                  currentPly === move.ply ? 'active' : ''
                }`}
                onClick={() => setCurrentPly(move.ply)}
              >
                {move.color === 'white' ? `${move.move_number}. ` : ''}
                {move.san}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

export default GameReplay