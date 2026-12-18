import React from 'react';

export const BackgroundScene: React.FC = () => (
  <div
    className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden no-print"
    aria-hidden="true"
  >
    <div className="absolute -top-56 -start-40 h-[34rem] w-[34rem] rounded-full bg-cyan-400/10 blur-[110px]" />
    <div className="absolute top-1/3 -end-48 h-[30rem] w-[30rem] rounded-full bg-emerald-400/10 blur-[120px]" />
    <div className="absolute inset-0 opacity-[0.035] dark:opacity-[0.045]"
      style={{ backgroundImage: 'linear-gradient(rgba(148,163,184,.45) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.45) 1px, transparent 1px)', backgroundSize: '48px 48px' }}
    />
  </div>
);
