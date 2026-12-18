import { useState } from "react";
import { ArrowRight, Boxes, LockKeyhole, Mail } from "lucide-react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getErrorMessage } from "../services/api";

export default function LoginPage() {
  const { isAuthenticated, login } = useAuth();
  const [email, setEmail] = useState("admin@dundermifflin.local");
  const [password, setPassword] = useState("ChangeMe123!");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (isAuthenticated) return <Navigate to="/" replace />;

  async function submit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(email, password);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <a className="skip-link" href="#login-form">Skip to sign in</a>
      <section className="login-brand-panel">
        <div className="login-brand">
          <div className="brand-mark">DM</div>
          <div className="brand-wordmark"><strong>Dunder Mifflin</strong><span>PAPER COMPANY</span></div>
        </div>
        <div className="login-brand-copy">
          <span className="overline">THE SHIPMENT TRACKER</span>
          <h1>Every delivery.<br /><span>In good hands.</span></h1>
          <p>One clear view of your paper shipments, from warehouse to doorstep.</p>
        </div>
        <div className="login-proof"><Boxes size={18} /><span>Live visibility across your supply chain</span></div>
      </section>
      <section className="login-form-panel" id="login-form">
        <div className="login-form-wrap">
          <div className="login-icon"><LockKeyhole size={21} /></div>
          <h2>Welcome back</h2>
          <p>Sign in to your operations workspace.</p>
          <form onSubmit={submit} className="form-stack">
            <label>Email address
              <span className="input-icon"><Mail size={16} /><input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></span>
            </label>
            <label>Password
              <span className="input-icon"><LockKeyhole size={16} /><input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></span>
            </label>
            {error && <div className="inline-error" role="alert" aria-live="assertive">{error}</div>}
            <button className="button button-primary login-submit" disabled={loading}>{loading ? "Signing in…" : <>Sign in <ArrowRight size={17} /></>}</button>
          </form>
          <div className="login-demo">Demo account · admin@dundermifflin.local</div>
        </div>
        <div className="login-footer">Dunder Mifflin Paper Company <span>·</span> Internal operations</div>
      </section>
    </main>
  );
}
