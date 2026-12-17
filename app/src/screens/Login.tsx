import { useState, type FormEvent } from 'react';

import { errorMessage, login, type Profile } from '../api';
import { useAutoFocus } from '../remote';

interface Props {
  onSuccess: (profile: Profile) => void;
}

export default function Login({ onSuccess }: Props) {
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useAutoFocus('login');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    if (!code.trim() || !password) {
      setError('Informe o código e a senha.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      onSuccess(await login(code, password));
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível entrar. Tente de novo.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="screen center">
      <form className="card" onSubmit={submit}>
        <h1>SergioTV</h1>
        <p className="muted">Entre com o código e a senha que você recebeu.</p>
        <label className="field">
          <span>Código</span>
          <input
            data-autofocus=""
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="XXXX-XXXX"
            autoComplete="username"
            autoCapitalize="characters"
            spellCheck={false}
          />
        </label>
        <label className="field">
          <span>Senha</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary" type="submit" disabled={loading}>
          {loading ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}
