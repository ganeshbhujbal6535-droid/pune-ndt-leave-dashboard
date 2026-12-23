import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

class AppErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error("ERP render error:", error, info); }
  render() {
    if (this.state.error) return <main style={{minHeight:"100vh",padding:24,background:"#f4f7fb",fontFamily:"Arial,sans-serif",color:"#172f46"}}>
      <section style={{maxWidth:720,margin:"40px auto",padding:24,background:"#fff",border:"1px solid #e3e9ef",borderRadius:12}}>
        <h1>Pune NDT Services ERP</h1><h2>Application startup error</h2>
        <p>The page could not render. Share this error with the ERP developer:</p>
        <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",padding:14,background:"#f6f7f9",borderRadius:8}}>{String(this.state.error?.stack || this.state.error?.message || this.state.error)}</pre>
        <button onClick={()=>location.reload()} style={{padding:"10px 16px",background:"#155d88",color:"#fff",border:0,borderRadius:8}}>Reload</button>
      </section></main>;
    return this.props.children;
  }
}

const rootElement = document.getElementById("root");
if (rootElement) {
  createRoot(rootElement).render(<React.StrictMode><AppErrorBoundary><App /></AppErrorBoundary></React.StrictMode>);
} else {
  document.body.innerHTML = "<main style='padding:24px;font-family:Arial'>Pune NDT ERP: root element #root was not found.</main>";
}

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.warn("PNS ERP service worker registration failed:", error);
    });
  });
}