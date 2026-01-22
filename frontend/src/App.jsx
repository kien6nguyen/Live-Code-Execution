import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import Editor from '@monaco-editor/react';
import { Play, Save, CheckCircle, XCircle, Clock, AlertCircle } from 'lucide-react';

const API_BASE = 'http://localhost:3001/api';

function App() {
  const [sessionId, setSessionId] = useState(null);
  const [code, setCode] = useState("// Loading session...");
  const [language, setLanguage] = useState('python');
  const [execution, setExecution] = useState(null);
  const [status, setStatus] = useState('idle'); // idle, saving, running, polling
  const saveTimeoutRef = useRef(null);

  // Initialize session
  useEffect(() => {
    const initSession = async () => {
      try {
        const savedId = localStorage.getItem('livecode_session_id');

        if (savedId) {
          // Try to resume old session
          try {
            const res = await axios.get(`${API_BASE}/code-sessions/${savedId}`);
            setSessionId(res.data.id);
            setCode(res.data.source_code);
            setLanguage(res.data.language || 'python');
            return;
          } catch (e) {
            console.log("Old session expired or not found, creating new one");
          }
        }

        // Create new session if none exists or old one failed
        const res = await axios.post(`${API_BASE}/code-sessions`, {
          language: 'python',
          source_code: "print('Hello, Live Code!')"
        });
        setSessionId(res.data.session_id);
        setCode("print('Hello, Live Code!')");
        localStorage.setItem('livecode_session_id', res.data.session_id);
      } catch (err) {
        console.error("Failed to init session", err);
      }
    };
    initSession();
  }, []);

  // Autosave logic
  const handleEditorChange = (value) => {
    setCode(value);
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);

    saveTimeoutRef.current = setTimeout(async () => {
      if (!sessionId) return;
      try {
        setStatus('saving');
        await axios.patch(`${API_BASE}/code-sessions/${sessionId}`, {
          language,
          source_code: value
        });
        setStatus('idle');
      } catch (err) {
        console.error("Autosave failed", err);
        setStatus('idle');
      }
    }, 1000);
  };

  const runCode = async () => {
    if (!sessionId) return;
    try {
      setStatus('running');
      const res = await axios.post(`${API_BASE}/code-sessions/${sessionId}/run`);
      const execId = res.data.execution_id;
      pollExecution(execId);
    } catch (err) {
      console.error("Run failed", err);
      setStatus('idle');
    }
  };

  const pollExecution = async (execId) => {
    setStatus('polling');
    const interval = setInterval(async () => {
      try {
        const res = await axios.get(`${API_BASE}/executions/${execId}`);
        setExecution(res.data);
        if (['COMPLETED', 'FAILED', 'TIMEOUT'].includes(res.data.status)) {
          clearInterval(interval);
          setStatus('idle');
        }
      } catch (err) {
        console.error("Polling failed", err);
        clearInterval(interval);
        setStatus('idle');
      }
    }, 1000);
  };

  const handleLanguageChange = async (newLang) => {
    setLanguage(newLang);
    if (!sessionId) return;
    try {
      setStatus('saving');
      await axios.patch(`${API_BASE}/code-sessions/${sessionId}`, {
        language: newLang,
        source_code: code
      });
      setStatus('idle');
    } catch (err) {
      console.error("Failed to update language", err);
      setStatus('idle');
    }
  };

  return (
    <div className="container" style={{ padding: '20px', maxWidth: '1200px', margin: '0 auto' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h1>Live Code Platform</h1>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <select
            value={language}
            onChange={(e) => handleLanguageChange(e.target.value)}
            style={{ padding: '8px', borderRadius: '4px', background: '#1e293b', color: 'white', border: '1px solid #334155' }}
          >
            <option value="python">Python</option>
            <option value="javascript">JavaScript</option>
            <option value="cpp">C++</option>
            <option value="java">Java</option>
          </select>
          <button className="btn btn-primary" onClick={runCode} disabled={status === 'running' || status === 'polling'}>
            <Play size={18} /> Run Code
          </button>
          <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
            {status === 'saving' ? 'Saving...' : status === 'polling' ? 'Executing...' : 'Ready'}
          </span>
        </div>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', height: '600px' }}>
        <div className="glass" style={{ overflow: 'hidden' }}>
          <Editor
            height="100%"
            defaultLanguage={language}
            theme="vs-dark"
            value={code}
            onChange={handleEditorChange}
            options={{
              fontSize: 14,
              minimap: { enabled: false },
              padding: { top: 10 }
            }}
          />
        </div>

        <div className="glass" style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '15px', borderBottom: '1px solid rgba(255,255,255,0.1)', display: 'flex', justifyContent: 'space-between' }}>
            <h3 style={{ fontSize: '1rem', color: '#94a3b8' }}>Execution Results</h3>
            {execution && (
              <span className={`status-badge status-${execution.status.toLowerCase()}`}>
                {execution.status}
              </span>
            )}
          </div>

          <div style={{ flex: 1, padding: '15px', overflowY: 'auto', fontFamily: 'monospace', fontSize: '13px' }}>
            {execution ? (
              <>
                {execution.stdout && (
                  <div style={{ marginBottom: '15px' }}>
                    <div style={{ color: '#10b981', marginBottom: '5px' }}>stdout:</div>
                    <pre style={{ margin: 0 }}>{execution.stdout}</pre>
                  </div>
                )}
                {execution.stderr && (
                  <div>
                    <div style={{ color: '#ef4444', marginBottom: '5px' }}>stderr:</div>
                    <pre style={{ margin: 0 }}>{execution.stderr}</pre>
                  </div>
                )}
                {!execution.stdout && !execution.stderr && execution.status === 'COMPLETED' && (
                  <div style={{ color: '#64748b' }}>No output returned.</div>
                )}
                <div style={{ marginTop: '20px', fontSize: '0.75rem', color: '#64748b', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '10px' }}>
                  Execution Time: {execution.execution_time_ms}ms
                </div>
              </>
            ) : (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}>
                Run your code to see results here.
              </div>
            )}
          </div>
        </div>
      </div>

      <section style={{ marginTop: '40px', padding: '20px' }} className="glass">
        <h2>System Evaluation</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '30px', marginTop: '20px' }}>
          <div>
            <h3 style={{ color: '#10b981', marginBottom: '10px' }}>Benefits</h3>
            <ul style={{ color: '#94a3b8', lineHeight: '1.6' }}>
              <li><strong>Asynchronous Execution:</strong> Uses BullMQ and Redis to handle long-running code without blocking the API.</li>
              <li><strong>Scalability:</strong> Queue-based workers can be scaled horizontally to handle high concurrency.</li>
              <li><strong>Safety:</strong> Simple timeout mechanism (5s) prevents infinite loops from hanging workers.</li>
              <li><strong>Real-time Feedback:</strong> Periodic autosaving ensures code is never lost during simulations.</li>
              <li><strong>User Experience:</strong> Integrated editor (Monaco) provides a professional coding feel.</li>
            </ul>
          </div>
          <div>
            <h3 style={{ color: '#ef4444', marginBottom: '10px' }}>Drawbacks / Future Improvements</h3>
            <ul style={{ color: '#94a3b8', lineHeight: '1.6' }}>
              <li><strong>Isolation Level:</strong> Current implementation uses <code>child_process</code>. For production, Docker containers or WebAssembly should be used for better security.</li>
              <li><strong>Resource Control:</strong> Memory limits are not strictly enforced in this simple version.</li>
              <li><strong>Network Safety:</strong> The child process has access to the host network; this needs restriction in a real environment.</li>
              <li><strong>Performance:</strong> Spawning a new process for every execution is slower than reusing containers or using a pool of warm workers.</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}

export default App;
