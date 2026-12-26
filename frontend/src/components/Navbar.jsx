

function Navbar() {
  return (
    <nav className="navbar">

      <div className="logo">
        <span>♟</span>
        ChessVision
      </div>

      <div className="nav-links">
        <a href="#">Dashboard</a>
        <a href="#">Analyze Game</a>
        <a href="#">My Progress</a>
      </div>

      <button className="login-btn">
        Login
      </button>

    </nav>
  )
}

export default Navbar