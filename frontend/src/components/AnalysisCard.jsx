// Reusable dashboard card for each game input option (Upload, Import URL, Enter Data)
function AnalysisCard({ icon, title, description, buttonText, onClick }) {
  return (
    <div className="analysis-card">
      <span className="card-icon">{icon}</span>
      <h2>{title}</h2>
      <p>{description}</p>
      <button onClick={onClick}>{buttonText}</button>
    </div>
  )
}

export default AnalysisCard