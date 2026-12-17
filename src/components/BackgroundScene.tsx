import React from 'react';

export const BackgroundScene: React.FC = () => {
  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden no-print"
      aria-hidden="true"
    >
      <img
        src="/assets/aistudio/1797466795619_6cc6a7fd.jpg"
        alt="نمای سه‌بعدی ایزومتریک زنجیره تامین، گمرک و انبار مرکزی بیلیون حساب در روز"
        className="w-full h-full object-cover object-center warehouse-day-img"
      />
      <img
        src="/assets/aistudio/1797466797718_e0211563.jpg"
        alt="نمای سه‌بعدی ایزومتریک زنجیره تامین، گمرک و انبار مرکزی بیلیون حساب در شب"
        className="w-full h-full object-cover object-center warehouse-night-img"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-light-surface/75 via-light-surface/15 to-light-surface/40 dark:from-dark-surface/70 dark:via-transparent dark:to-dark-surface/50 warehouse-bg-scrim" />
    </div>
  );
};
