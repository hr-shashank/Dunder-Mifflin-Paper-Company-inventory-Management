import { Activity, CirclePlay, ShieldCheck, TimerReset } from "lucide-react";
import { PageHeader } from "../components/UI";
import SimulationControls from "../components/SimulationControls";

export default function SimulationPage() {
  return (
    <div className="page">
      <PageHeader eyebrow="DEMO ENVIRONMENT" title="Simulation control" description="Move demo shipments along configured routes and observe live updates." />
      <div className="simulation-grid">
        <SimulationControls />
        <section className="panel simulation-info-card">
          <div className="panel-heading"><div><span className="eyebrow">SAFE DEMONSTRATION</span><h2>How simulation works</h2></div><ShieldCheck size={20} /></div>
          <ul className="simulation-list">
            <li><span className="simulation-list-icon"><CirclePlay size={16} /></span><span><strong>Route-based movement</strong><small>Vehicles progress through configured geographic waypoints; assigned demo shipments honor the configured driver launch delay and recurring breaks.</small></span></li>
            <li><span className="simulation-list-icon"><TimerReset size={16} /></span><span><strong>Driver schedule</strong><small>Set a dispatch delay, driving time before a break, and break duration. One simulator tick represents 15 simulated minutes.</small></span></li>
            <li><span className="simulation-list-icon"><Activity size={16} /></span><span><strong>Real-time event pipeline</strong><small>Each update is validated, saved to the event history, then broadcast over Socket.IO.</small></span></li>
            <li><span className="simulation-list-icon"><Activity size={16} /></span><span><strong>Missing-shipment scenario</strong><small>One demo shipment stops reporting and monitoring flags it as stale for investigation, not confirmed loss.</small></span></li>
            <li><span className="simulation-list-icon"><TimerReset size={16} /></span><span><strong>Safe reset</strong><small>Only demo shipments in the selected session are reset. Historical events are preserved.</small></span></li>
          </ul>
        </section>
      </div>
      <div className="simulation-note"><ShieldCheck size={16} /> Demo records are marked in the database and are separate from live operational shipments.</div>
    </div>
  );
}
