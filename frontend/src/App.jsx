import WaterRippleCanvas from "./components/common/WaterRippleCanvas.jsx"
import AIWaterAssistant from "./components/mana/AIWaterAssistant.jsx"
import AppRoutes from "./routes/AppRoutes.jsx"

function App() {
    return (
        <>
            <AppRoutes />
            <WaterRippleCanvas />
            <AIWaterAssistant />
        </>
    )
}

export default App