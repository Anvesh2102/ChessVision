import { useState, useRef } from 'react'
import AnalysisCard from './AnalysisCard'
import GameReplay from './GameReplay'

const SAMPLE_PGN = `[Event "ChessVision Sample Game"]
[Site "Local"]
[Date "2026.12.22"]
[White "Player White"]
[Black "Player Black"]
[Result "1-0"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`

function Dashboard() {
  const [selectedFile, setSelectedFile] = useState(null)
  const [sourceLabel, setSourceLabel] = useState('')
  const [activeInputMode, setActiveInputMode] = useState(null) // 'upload' | 'url' | 'paste' | 'sample'
  const [pgnText, setPgnText] = useState('')
  const [gameUrl, setGameUrl] = useState('')
  const [validationResult, setValidationResult] = useState(null)
  const [parsedGame, setParsedGame] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const [apiError, setApiError] = useState('')
  const fileInputRef = useRef(null)

  function resetFeedback() {
    setValidationResult(null)
    setParsedGame(null)
    setApiError('')
  }

  // 1. Upload a game
  function handleUpload() {
    setActiveInputMode('upload')
    fileInputRef.current.click()
  }

  function handleFileChange(event) {
    const file = event.target.files[0]
    if (!file) return

    if (!file.name.toLowerCase().endsWith('.pgn')) {
      setApiError('Please select a valid .pgn file.')
      return
    }

    const reader = new FileReader()

    reader.onload = function (loadEvent) {
      setSelectedFile(file)
      setSourceLabel(file.name)
      setPgnText(loadEvent.target.result)
      setActiveInputMode('upload')
      resetFeedback()
    }

    reader.onerror = function () {
      setApiError('Unable to read the selected file.')
    }

    reader.readAsText(file)
  }

  // 2. Import from a platform
  function handleImportMode() {
    setActiveInputMode('url')
    setSelectedFile(null)
    setSourceLabel('Platform Import')
    resetFeedback()
  }

  async function handleUrlImport() {
    const trimmed = gameUrl.trim()
    if (!trimmed) {
      setApiError('Please paste a Chess.com or Lichess game URL.')
      return
    }

    setIsLoading(true)
    resetFeedback()

    try {
      const response = await fetch('http://127.0.0.1:8000/api/import-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: trimmed }),
      })

      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`)
      }

      const data = await response.json()
      setValidationResult(data)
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

  // 3. Enter game data (PGN or FEN)
  function handleEnterDataMode() {
    setActiveInputMode('paste')
    setSelectedFile(null)
    setSourceLabel('Manual Game Data')
    setPgnText('')
    resetFeedback()
  }

  // 4. Explore sample games
  function handleLoadSample() {
    setActiveInputMode('sample')
    setSelectedFile(null)
    setSourceLabel("Sample Game (Scholar's Mate)")
    setPgnText(SAMPLE_PGN)
    resetFeedback()
  }

  async function validatePGN() {
    const trimmed = pgnText.trim()
    if (!trimmed) {
      setApiError('Please provide PGN text before validating.')
      return
    }

    // Simple check so a FEN string isn't sent to the PGN-only endpoint blindly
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
      const response = await fetch(
        'http://127.0.0.1:8000/api/parse-pgn',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            pgn_text: trimmed,
          }),
        }
      )

      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`)
      }

      const data = await response.json()
      setValidationResult(data)
      if (data.valid){
        setParsedGame(data)
      }

    } catch (error) {
      console.error('API Error:', error)
      setApiError(
        error.message || 'Unable to connect to ChessVision backend.'
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <main className="dashboard">
      <section className="welcome">
        <h1>ChessVision</h1>
        <p>Choose how you want to analyse your game.</p>
      </section>

      {/* Hidden file input */}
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
          <p>Source: {sourceLabel || selectedFile?.name}</p>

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

          {validationResult && (
            <div
              className={`validation-result ${
                validationResult.valid ? 'success' : 'error'
              }`}
            >
              <h3>
                {validationResult.valid
                  ? '✅ PGN Validated Successfully'
                  : '❌ Invalid PGN'}
              </h3>

              {validationResult.valid ? (
                <>
                  <p>White: {validationResult.headers?.white}</p>
                  <p>Black: {validationResult.headers?.black}</p>
                  <p>Result: {validationResult.headers?.result}</p>
                  <p>
                    Total Moves: {Math.ceil(validationResult.total_plies / 2)} (
                    {validationResult.total_plies} plies)
                  </p>
                </>
              ) : (
                <p>{validationResult.message}</p>
              )}
            </div>
          )}
        </section>
      )}
      {parsedGame && <GameReplay gameData={parsedGame} />}

    </main>
  )
}

export default Dashboard