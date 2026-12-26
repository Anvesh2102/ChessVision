import './App.css'
import Navbar from './components/Navbar'
import Dashboard from './components/Dashboard'

// Root component: renders the top navigation bar and main analysis dashboard
function App() {
  return (
    <div className="app">
      <Navbar />
      <Dashboard />
    </div>
  )
}

export default App