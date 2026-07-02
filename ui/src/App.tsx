import { Route, Routes } from "react-router-dom";
import Landing from "./pages/Landing";
import Wizard from "./pages/Wizard";
import Business from "./pages/Business";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/demo" element={<Wizard />} />
      <Route path="/b/:slug" element={<Business />} />
    </Routes>
  );
}
