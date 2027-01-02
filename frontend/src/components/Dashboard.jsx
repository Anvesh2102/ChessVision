import { useState, useRef } from 'react'
import AnalysisCard from './AnalysisCard'
import GameReplay from './GameReplay'

const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'

const SAMPLE_PGN = `[Event "ChessVision Sample Game"]
[Site "Local"]
[Date "2026.12.22"]
[White "Player White"]
[Black "Player Black"]
[Result "1-0"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`

// Main dashboard: handles game input (upload, URL, paste, sample) and swaps to GameReplay when loaded
function Dashboard() {
  const [sourceLabel, setSourceLabel] = useState('')
  const [activeInputMode, setActiveInputMode] = useState(null) // 'upload' | 'url' | 'paste' | 'sample'
  const [pgnText, setPgnText] = useState('')
  const [gameUrl, setGameUrl] = useState('')
  const [parsedGame, setParsedGame] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const [apiError, setApiError] = useState('')
  const fileInputRef = useRef(null)

  // Clears previous game and error state whenever the user switches inputs
  function resetFeedback() {
    setParsedGame(null)
    setApiError('')
  }

  // 1. Trigger the hidden .pgn file picker
  function handleUpload() {
    fileInputRef.current.click()
  }

  // Reads the selected .pgn file as plain text in the browser
  function handleFileChange(event) {
    const file = event.target.files[0]
    if (!file) return

    if (!file.name.toLowerCase().endsWith('.pgn')) {
      setApiError('Please select a valid .pgn file.')
      return
    }

    const reader = new FileReader()
    reader.onload = (loadEvent) => {
      setSourceLabel(file.name)
      setPgnText(loadEvent.target.result)
      setActiveInputMode('upload')
      resetFeedback()
    }
    reader.onerror = () => {
      setApiError('Unable to read the selected file.')
    }
    reader.readAsText(file)
  }

  // 2. Switch to URL import mode (Lichess / Chess.com)
  function handleImportMode() {
    setActiveInputMode('url')
    setSourceLabel('Platform Import')
    resetFeedback()
  }

  // Calls the backend to fetch and parse a game from Lichess or Chess.com
  async function handleUrlImport() {
    const trimmed = gameUrl.trim()
    if (!trimmed) {
      setApiError('Please paste a Chess.com or Lichess game URL.')
      return
    }

    setIsLoading(true)
    resetFeedback()

    try {
      const response = await fetch(`${API_BASE}/api/import-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      })

      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`)
      }

      const data = await response.json()
      if (data.valid) {
        setParsedGame(data)
        setSourceLabel(trimmed)
      } else {
        setApiError(data.message || 'Could not import this game URL.')
      }
    } catch (error) {
      console.error('URL Import Error:', error)
      setApiError(error.message || 'Unable to connect to ChessVision backend.')
    } finally {
      setIsLoading(false)
    }
  }

  // 3. Switch to manual PGN/FEN paste mode
  function handleEnterDataMode() {
    setActiveInputMode('paste')
    setSourceLabel('Manual Game Data')
    setPgnText('')
    resetFeedback()
  }

  // 4. Load the built-in Scholar's Mate sample game
  function handleLoadSample() {
    setActiveInputMode('sample')
    setSourceLabel("Sample Game (Scholar's Mate)")
    setPgnText(SAMPLE_PGN)
    resetFeedback()
  }

  // Sends PGN text to the backend parser; launches GameReplay on success
  async function validatePGN() {
    const trimmed = pgnText.trim()
    if (!trimmed) {
      setApiError('Please provide PGN text before validating.')
      return
    }

    // Prevent raw FEN strings from being sent to the PGN-only endpoint
    const looksLikeFen =
      trimmed.split('/').length === 8 && !trimmed.includes('1.')
    if (looksLikeFen) {
      setApiError(
        'FEN position detected. Dedicated FEN position analysis will be added in a future step—please enter PGN text for validation.'
      )
      return
    }

    setIsLoading(true)
    resetFeedback()

    try {
      const response = await fetch(`${API_BASE}/api/parse-pgn`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pgn_text: trimmed }),
      })

      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`)
      }

      const data = await response.json()
      if (data.valid) {
        setParsedGame(data)
      } else {
        setApiError(data.message || 'Invalid PGN.')
      }
    } catch (error) {
      console.error('API Error:', error)
      setApiError(error.message || 'Unable to connect to ChessVision backend.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <main className="dashboard">
      <section className="welcome">
        <h1>ChessVision</h1>
        <p>Understand your chess games, Improve Every Move.</p>
      </section>

      {/* Hidden file input triggered by the Upload PGN card */}
      <input
        type="file"
        accept=".pgn"
        ref={fileInputRef}
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />

      <section className="analysis-options">
        <AnalysisCard
          icon="📂"
          title="Upload a game"
          description="Upload PGN files or supported game data."
          buttonText="Upload PGN"
          onClick={handleUpload}
        />

        <AnalysisCard
          icon="🔗"
          title="Import from a platform"
          description="Paste a Chess.com or Lichess game URL."
          buttonText="Import URL"
          onClick={handleImportMode}
        />

        <AnalysisCard
          icon="♟️"
          title="Enter game data"
          description="Paste PGN text or enter a FEN position."
          buttonText="Enter Data"
          onClick={handleEnterDataMode}
        />
      </section>

      <section className="sample-banner">
        <div className="sample-banner-text">
          <h3>📊 Explore sample games</h3>
          <p>Try prepared games without uploading anything.</p>
        </div>
        <button onClick={handleLoadSample}>Explore Samples</button>
      </section>

      {apiError && (
        <div className="validation-result error">
          <p>⚠️ {apiError}</p>
        </div>
      )}

      {/* Show GameReplay once a game is loaded; otherwise show the active input box */}
      {parsedGame ? (
        <GameReplay gameData={parsedGame} />
      ) : (
        <>
          {activeInputMode === 'url' && (
            <section className="pgn-preview">
              <h2>Import from a platform</h2>
              <p>Paste a Chess.com or Lichess game URL.</p>
              <input
                type="url"
                className="url-input"
                placeholder="https://lichess.org/..."
                value={gameUrl}
                onChange={(e) => {
                  setGameUrl(e.target.value)
                  resetFeedback()
                }}
              />
              <button onClick={handleUrlImport} disabled={isLoading}>
                {isLoading ? 'Importing...' : 'Import Game'}
              </button>
            </section>
          )}

          {(activeInputMode === 'paste' ||
            (pgnText && activeInputMode !== 'url')) && (
            <section className="pgn-preview">
              <h2>Selected Game</h2>
              <p>Source: {sourceLabel}</p>

              <h3>Game Data:</h3>
              {activeInputMode === 'paste' ? (
                <textarea
                  className="pgn-textarea"
                  rows={10}
                  placeholder="Paste PGN text or enter a FEN position..."
                  value={pgnText}
                  onChange={(e) => {
                    setPgnText(e.target.value)
                    resetFeedback()
                  }}
                />
              ) : (
                <pre>{pgnText}</pre>
              )}

              <button onClick={validatePGN} disabled={isLoading}>
                {isLoading ? 'Validating...' : 'Validate PGN'}
              </button>
            </section>
          )}
        </>
      )}
    </main>
  )
}

export default Dashboard