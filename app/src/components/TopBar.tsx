import type { ReactNode } from 'react';

interface Props {
  title: string;
  onBack?: () => void;
  children?: ReactNode;
}

export default function TopBar({ title, onBack, children }: Props) {
  return (
    <div className="topbar">
      {onBack && (
        <button className="btn" onClick={onBack}>
          Voltar
        </button>
      )}
      <h1>{title}</h1>
      {children}
    </div>
  );
}
