import React, { useState } from 'react';
import { STITCH_IMAGES } from '../data/accountingData';
import { ModuleId } from '../types';

interface BackgroundSceneProps {
  activeModule: ModuleId;
}

export const IsometricWarehouseSvg: React.FC<{ className?: string }> = ({ className = '' }) => (
  <>
    {/* Daytime 3D Isometric Logistics Port, Customs Yard & Cutaway High-Bay Warehouse */}
    <svg
      viewBox="0 0 1440 1024"
      preserveAspectRatio="xMidYMid slice"
      className={`w-full h-full object-cover warehouse-day-img ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="dayGround" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#DCE6F2" />
          <stop offset="50%" stopColor="#EAEFF7" />
          <stop offset="100%" stopColor="#D6E1EE" />
        </linearGradient>
        <linearGradient id="harborWater" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="60%" stopColor="#7DD3FC" />
          <stop offset="100%" stopColor="#BAE6FD" />
        </linearGradient>
        <linearGradient id="roofMetalDay" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <linearGradient id="slabFloorDay" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F1F5F9" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </linearGradient>
        <linearGradient id="roadAsphaltDay" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#64748B" stopOpacity="0.48" />
        </linearGradient>
        <pattern id="isoGridDay" width="64" height="37" patternUnits="userSpaceOnUse">
          <path d="M 32 0 L 64 18.5 L 32 37 L 0 18.5 Z" fill="none" stroke="#94A3B8" strokeOpacity="0.18" strokeWidth="1" />
        </pattern>
      </defs>

      <rect width="1440" height="1024" fill="url(#dayGround)" />
      <rect width="1440" height="1024" fill="url(#isoGridDay)" />

      {/* Harbor Basin & Quay (Top-Left) */}
      <polygon points="0,0 590,0 320,162 0,348" fill="url(#harborWater)" />
      <polygon points="0,336 320,150 582,0 610,0 338,162 0,360" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="1.2" />

      {/* Water Ripples */}
      <g stroke="#E0F2FE" strokeWidth="2" strokeLinecap="round" opacity="0.65">
        <line x1="60" y1="70" x2="135" y2="27" />
        <line x1="25" y1="150" x2="90" y2="112" />
        <line x1="185" y1="62" x2="270" y2="13" />
      </g>

      {/* Container Cargo Ship Docked at Harbor */}
      <g transform="translate(55, 22)">
        {/* Hull */}
        <polygon points="10,165 110,224 275,128 195,82 40,148" fill="#991B1B" />
        <polygon points="10,153 110,212 275,116 175,58" fill="#B50C08" />
        <polygon points="24,149 112,200 256,116 168,65" fill="#E2E8F0" />
        {/* Bridge Superstructure */}
        <polygon points="175,88 214,110 214,70 175,48" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
        <polygon points="214,110 245,92 245,52 214,70" fill="#CBD5E1" />
        <polygon points="175,48 206,30 245,52 214,70" fill="#F8FAFC" />
        <rect x="190" y="64" width="12" height="6" fill="#0369A1" transform="skewY(28)" />
        {/* Deck Container Stacks */}
        <g transform="translate(56, 128)">
          <polygon points="0,18 32,36 32,20 0,2" fill="#0284C7" />
          <polygon points="32,36 68,15 68,-1 32,20" fill="#0369A1" />
          <polygon points="0,2 36,-19 68,-1 32,20" fill="#38BDF8" />
        </g>
        <g transform="translate(96, 105)">
          <polygon points="0,18 32,36 32,20 0,2" fill="#D92D20" />
          <polygon points="32,36 68,15 68,-1 32,20" fill="#991B1B" />
          <polygon points="0,2 36,-19 68,-1 32,20" fill="#F87171" />
        </g>
        <g transform="translate(76, 98)">
          <polygon points="0,18 32,36 32,20 0,2" fill="#EA580C" />
          <polygon points="32,36 68,15 68,-1 32,20" fill="#C2410C" />
          <polygon points="0,2 36,-19 68,-1 32,20" fill="#FB923C" />
        </g>
      </g>

      {/* Main Two-Lane Isometric Logistics Roads */}
      <polygon points="0,552 870,48 964,102 68,618" fill="url(#roadAsphaltDay)" />
      <polygon points="155,260 1070,790 980,842 65,312" fill="url(#roadAsphaltDay)" />
      <polygon points="0,780 650,405 730,451 50,844" fill="url(#roadAsphaltDay)" />
      <line x1="25" y1="578" x2="915" y2="65" stroke="#FFFFFF" strokeWidth="2.5" strokeDasharray="18 14" opacity="0.88" />
      <line x1="110" y1="286" x2="1025" y2="816" stroke="#FFFFFF" strokeWidth="2.5" strokeDasharray="18 14" opacity="0.88" />
      <line x1="35" y1="808" x2="690" y2="428" stroke="#FFFFFF" strokeWidth="2.5" strokeDasharray="18 14" opacity="0.88" />

      {/* Port Gantry Crane & Customs Container Yard (Center-Left) */}
      <g transform="translate(45, 225)">
        {/* Container Stacks Row 1 */}
        <g transform="translate(150, 92)">
          <polygon points="0,26 44,51 44,27 0,2" fill="#B50C08" />
          <polygon points="44,51 94,22 94,-2 44,27" fill="#7F1D1D" />
          <polygon points="0,2 50,-27 94,-2 44,27" fill="#EF4444" />
          <g transform="translate(0, -24)">
            <polygon points="0,26 44,51 44,27 0,2" fill="#EA580C" />
            <polygon points="44,51 94,22 94,-2 44,27" fill="#C2410C" />
            <polygon points="0,2 50,-27 94,-2 44,27" fill="#FB923C" />
          </g>
        </g>
        {/* Container Stacks Row 2 */}
        <g transform="translate(88, 128)">
          <polygon points="0,26 44,51 44,27 0,2" fill="#0369A1" />
          <polygon points="44,51 94,22 94,-2 44,27" fill="#0C4A6E" />
          <polygon points="0,2 50,-27 94,-2 44,27" fill="#38BDF8" />
          <g transform="translate(52, 30)">
            <polygon points="0,26 44,51 44,27 0,2" fill="#475569" />
            <polygon points="44,51 94,22 94,-2 44,27" fill="#334155" />
            <polygon points="0,2 50,-27 94,-2 44,27" fill="#94A3B8" />
          </g>
        </g>
        {/* Amber/Crimson Gantry Crane */}
        <line x1="82" y1="158" x2="82" y2="28" stroke="#EA580C" strokeWidth="6" />
        <line x1="168" y1="108" x2="168" y2="-22" stroke="#EA580C" strokeWidth="6" />
        <line x1="42" y1="45" x2="232" y2="-65" stroke="#F97316" strokeWidth="8" />
        <line x1="82" y1="28" x2="168" y2="-22" stroke="#C2410C" strokeWidth="5" />
        <line x1="186" y1="-34" x2="186" y2="30" stroke="#334155" strokeWidth="2" />
        <polygon points="164,34 196,52 214,41 182,23" fill="#B50C08" />
      </g>

      {/* Main Cutaway Central Industrial Warehouse (Visible in RTL center-left open hero window) */}
      <g transform="translate(305, 165)">
        {/* Concrete Apron & Foundation */}
        <polygon points="-25,215 265,383 605,186 315,18" fill="url(#slabFloorDay)" stroke="#94A3B8" strokeWidth="1.5" />

        {/* Back Cutaway Walls */}
        <polygon points="35,185 315,23 315,-65 35,97" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1.2" />
        <polygon points="315,23 565,168 565,80 315,-65" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="1.2" />

        {/* High-Bay Cutaway Steel Racks (4 Isometric Tiers of Steel + Pallets/Reels) */}
        {[
          { x: 105, y: 120 },
          { x: 162, y: 88 },
          { x: 222, y: 54 },
          { x: 205, y: 168 },
        ].map((rack, idx) => (
          <g key={idx} transform={`translate(${rack.x}, ${rack.y})`}>
            {/* Steel Blue Uprights */}
            <line x1="0" y1="36" x2="0" y2="-28" stroke="#0369A1" strokeWidth="3" />
            <line x1="48" y1="64" x2="48" y2="0" stroke="#0369A1" strokeWidth="3" />
            <line x1="92" y1="38" x2="92" y2="-26" stroke="#0369A1" strokeWidth="2.5" />
            {/* Tier 1 Goods */}
            <polygon points="4,18 46,42 88,18 46,-6" fill="#F8FAFC" stroke="#EA580C" strokeWidth="1.5" />
            <polygon points="10,12 28,22 28,8 10,-2" fill="#D97706" />
            <polygon points="32,24 44,31 44,17 32,10" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="0.8" />
            <polygon points="56,22 76,10 76,-4 56,8" fill="#0284C7" />
            {/* Tier 2 Goods */}
            <polygon points="4,-8 46,16 88,-8 46,-32" fill="#F8FAFC" stroke="#EA580C" strokeWidth="1.5" />
            <polygon points="12,-14 34,-1 34,-14 12,-27" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="0.8" />
            <polygon points="46,4 72,-11 72,-23 46,-8" fill="#FB923C" />
          </g>
        ))}

        {/* Robotic Palletizer Arm & Aisle Forklift inside Cutaway Bay */}
        <g transform="translate(275, 222)">
          <ellipse cx="0" cy="0" rx="14" ry="8" fill="#334155" />
          <line x1="0" y1="0" x2="-8" y2="-24" stroke="#EA580C" strokeWidth="5" strokeLinecap="round" />
          <line x1="-8" y1="-24" x2="12" y2="-32" stroke="#F97316" strokeWidth="4" strokeLinecap="round" />
          <polygon points="6,-24 22,-15 32,-21 16,-30" fill="#B50C08" />
        </g>

        {/* Orange Aisle Forklift */}
        <g transform="translate(155, 228)">
          <polygon points="0,12 18,22 18,12 0,2" fill="#EA580C" />
          <polygon points="18,22 34,13 34,3 18,12" fill="#C2410C" />
          <line x1="28" y1="15" x2="28" y2="-10" stroke="#1E293B" strokeWidth="2.5" />
          <polygon points="30,8 42,15 48,11 36,4" fill="#FCD34D" />
        </g>

        {/* Enclosed Right-Half Roof with Skylights & Crimson Fascia */}
        <polygon points="225,212 565,16 565,104 225,300" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="1.2" />
        <polygon points="225,212 565,16 565,2 225,198" fill="#B50C08" />
        <polygon points="105,128 430,-60 565,18 240,206" fill="url(#roofMetalDay)" stroke="#CBD5E1" strokeWidth="1.5" />

        {/* Roof Skylights */}
        <polygon points="215,96 290,53 335,79 260,122" fill="#0369A1" opacity="0.72" />
        <polygon points="315,38 390,-5 435,21 360,64" fill="#0369A1" opacity="0.65" />
        <polygon points="285,136 360,93 405,119 330,162" fill="#38BDF8" opacity="0.68" />

        {/* Front Left Wall & 3 Loading Dock Bay Doors */}
        <polygon points="35,185 225,295 225,210 35,100" fill="#E2E8F0" opacity="0.68" />
        <polygon points="75,208 108,227 108,185 75,166" fill="#1E293B" />
        <polygon points="124,236 157,255 157,213 124,194" fill="#1E293B" />
        <polygon points="173,264 206,283 206,241 173,222" fill="#334155" />

        {/* Semi-Trucks Docked at Loading Bays */}
        {[
          { x: 42, y: 215, cab: '#B50C08' },
          { x: 96, y: 246, cab: '#0369A1' },
        ].map((trk, i) => (
          <g key={i} transform={`translate(${trk.x}, ${trk.y})`}>
            <polygon points="-28,32 10,54 10,26 -28,4" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1" />
            <polygon points="10,54 52,30 52,2 10,26" fill="#E2E8F0" />
            <polygon points="-28,4 14,-20 52,2 10,26" fill="#F8FAFC" />
            <polygon points="-44,42 -28,51 -28,30 -44,21" fill={trk.cab} />
            <polygon points="-28,51 -14,43 -14,22 -28,30" fill="#991B1B" />
          </g>
        ))}
      </g>

      {/* White Delivery Vans on Isometric Roads */}
      {[
        { x: 245, y: 445 },
        { x: 525, y: 475 },
        { x: 750, y: 255 },
      ].map((van, i) => (
        <g key={i} transform={`translate(${van.x}, ${van.y})`}>
          <polygon points="0,20 30,37 30,22 0,5" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1" />
          <polygon points="30,37 56,22 56,7 30,22" fill="#CBD5E1" />
          <polygon points="0,5 26,-10 56,7 30,22" fill="#F8FAFC" />
          <polygon points="30,37 44,29 44,18 30,26" fill="#0369A1" opacity="0.85" />
          <circle cx="12" cy="30" r="3.5" fill="#1E293B" />
          <circle cx="40" cy="32" r="3.5" fill="#1E293B" />
        </g>
      ))}

      {/* Secondary Logistics Yard Depot (Top Right) */}
      <g transform="translate(910, 125)">
        <polygon points="10,95 105,150 105,100 10,45" fill="#CBD5E1" />
        <polygon points="105,150 198,96 198,46 105,100" fill="#94A3B8" />
        <polygon points="10,45 103,-9 198,46 105,100" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.2" />
        <polygon points="10,45 105,100 105,90 10,35" fill="#0369A1" />
      </g>

      {/* Landscaped Green Trees */}
      <g fill="#15803D" opacity="0.7">
        <ellipse cx="475" cy="515" rx="14" ry="9" />
        <ellipse cx="505" cy="532" rx="11" ry="7" />
        <ellipse cx="290" cy="382" rx="12" ry="8" />
        <ellipse cx="860" cy="288" rx="14" ry="9" />
        <ellipse cx="892" cy="306" rx="12" ry="8" />
        <ellipse cx="145" cy="492" rx="13" ry="8" />
      </g>
    </svg>

    {/* Nighttime 3D Isometric Logistics Port & Illuminated Cutaway Warehouse */}
    <svg
      viewBox="0 0 1440 1024"
      preserveAspectRatio="xMidYMid slice"
      className={`w-full h-full object-cover warehouse-night-img ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="nightGround" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#070E1C" />
          <stop offset="50%" stopColor="#0D192E" />
          <stop offset="100%" stopColor="#091222" />
        </linearGradient>
        <radialGradient id="hubGlowNight" cx="44%" cy="38%" r="48%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.28" />
          <stop offset="55%" stopColor="#F59E0B" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#070E1C" stopOpacity="0" />
        </radialGradient>
        <pattern id="isoGridNight" width="64" height="37" patternUnits="userSpaceOnUse">
          <path d="M 32 0 L 64 18.5 L 32 37 L 0 18.5 Z" fill="none" stroke="#38BDF8" strokeOpacity="0.09" strokeWidth="1" />
        </pattern>
      </defs>

      <rect width="1440" height="1024" fill="url(#nightGround)" />
      <rect width="1440" height="1024" fill="url(#isoGridNight)" />
      <rect width="1440" height="1024" fill="url(#hubGlowNight)" />

      {/* Harbor Water & Quay */}
      <polygon points="0,0 590,0 320,162 0,348" fill="#082F49" opacity="0.72" />
      <polygon points="0,336 320,150 582,0 610,0 338,162 0,360" fill="#1E293B" />

      {/* Illuminated Roads */}
      <polygon points="0,552 870,48 964,102 68,618" fill="#162238" />
      <polygon points="155,260 1070,790 980,842 65,312" fill="#162238" />
      <line x1="25" y1="578" x2="915" y2="65" stroke="#7DD3FC" strokeWidth="2" strokeDasharray="18 14" opacity="0.45" />
      <line x1="110" y1="286" x2="1025" y2="816" stroke="#FCA5A5" strokeWidth="2" strokeDasharray="18 14" opacity="0.32" />

      {/* Night Cargo Ship */}
      <g transform="translate(55, 22)">
        <polygon points="10,153 110,212 275,116 175,58" fill="#7F1D1D" />
        <polygon points="24,149 112,200 256,116 168,65" fill="#1E293B" />
        <polygon points="175,88 214,110 214,70 175,48" fill="#334155" />
        <rect x="190" y="64" width="12" height="6" fill="#FDBA74" transform="skewY(28)" />
        <g transform="translate(56, 128)">
          <polygon points="0,18 32,36 32,20 0,2" fill="#0369A1" />
          <polygon points="0,2 36,-19 68,-1 32,20" fill="#38BDF8" opacity="0.8" />
        </g>
        <g transform="translate(96, 105)">
          <polygon points="0,18 32,36 32,20 0,2" fill="#B50C08" />
          <polygon points="0,2 36,-19 68,-1 32,20" fill="#FCA5A5" opacity="0.7" />
        </g>
      </g>

      {/* Night Port Crane & Containers */}
      <g transform="translate(45, 225)">
        <g transform="translate(150, 92)">
          <polygon points="0,26 44,51 44,27 0,2" fill="#991B1B" />
          <polygon points="44,51 94,22 94,-2 44,27" fill="#7F1D1D" />
          <polygon points="0,2 50,-27 94,-2 44,27" fill="#EF4444" opacity="0.75" />
        </g>
        <g transform="translate(88, 128)">
          <polygon points="0,26 44,51 44,27 0,2" fill="#0369A1" />
          <polygon points="44,51 94,22 94,-2 44,27" fill="#082F49" />
          <polygon points="0,2 50,-27 94,-2 44,27" fill="#38BDF8" opacity="0.65" />
        </g>
        <line x1="82" y1="158" x2="82" y2="28" stroke="#D92D20" strokeWidth="6" />
        <line x1="168" y1="108" x2="168" y2="-22" stroke="#D92D20" strokeWidth="6" />
        <line x1="42" y1="45" x2="232" y2="-65" stroke="#FCA5A5" strokeWidth="7" />
        <line x1="186" y1="-34" x2="186" y2="30" stroke="#94A3B8" strokeWidth="2" />
      </g>

      {/* Illuminated Night Cutaway Warehouse */}
      <g transform="translate(305, 165)">
        <polygon points="-25,215 265,383 605,186 315,18" fill="#132035" stroke="#334155" strokeWidth="1.5" />
        <polygon points="35,185 315,23 315,-65 35,97" fill="#1E293B" stroke="#334155" strokeWidth="1.2" />

        {/* Lit Cutaway Storage Racks */}
        {[
          { x: 105, y: 120 },
          { x: 162, y: 88 },
          { x: 222, y: 54 },
          { x: 205, y: 168 },
        ].map((rack, idx) => (
          <g key={idx} transform={`translate(${rack.x}, ${rack.y})`}>
            <line x1="0" y1="36" x2="0" y2="-28" stroke="#38BDF8" strokeWidth="2.5" />
            <line x1="48" y1="64" x2="48" y2="0" stroke="#38BDF8" strokeWidth="2.5" />
            <line x1="92" y1="38" x2="92" y2="-26" stroke="#38BDF8" strokeWidth="2.2" />
            <polygon points="4,18 46,42 88,18 46,-6" fill="#1E293B" stroke="#F59E0B" strokeWidth="1.3" />
            <polygon points="4,-8 46,16 88,-8 46,-32" fill="#263349" stroke="#F59E0B" strokeWidth="1.3" />
            <polygon points="14,-13 38,0 38,-12 14,-25" fill="#FDBA74" opacity="0.72" />
          </g>
        ))}

        {/* Enclosed Roof & Glowing Skylights */}
        <polygon points="225,212 565,16 565,104 225,300" fill="#1E293B" stroke="#334155" strokeWidth="1.2" />
        <polygon points="225,212 565,16 565,2 225,198" fill="#D92D20" />
        <polygon points="105,128 430,-60 565,18 240,206" fill="#263349" stroke="#475569" strokeWidth="1.5" />
        <polygon points="215,96 290,53 335,79 260,122" fill="#38BDF8" opacity="0.45" />
        <polygon points="315,38 390,-5 435,21 360,64" fill="#38BDF8" opacity="0.38" />
        <polygon points="285,136 360,93 405,119 330,162" fill="#FDBA74" opacity="0.4" />

        {/* Glowing Dock Doors */}
        <polygon points="75,208 108,227 108,185 75,166" fill="#FDBA74" opacity="0.75" />
        <polygon points="124,236 157,255 157,213 124,194" fill="#FDBA74" opacity="0.6" />
        <polygon points="173,264 206,283 206,241 173,222" fill="#38BDF8" opacity="0.45" />
      </g>
    </svg>
  </>
);

export const BackgroundScene: React.FC<BackgroundSceneProps> = ({ activeModule }) => {
  const [dayError, setDayError] = useState(false);
  const [nightError, setNightError] = useState(false);

  const isOverview = activeModule === 'overview';

  return (
    <div className="fixed lg:absolute inset-0 z-0 pointer-events-none select-none overflow-hidden">
      {(dayError || nightError) && <IsometricWarehouseSvg />}

      {!dayError && (
        <img
          src={STITCH_IMAGES.warehouseDay}
          alt="نمای سه‌بعدی ایزومتریک زنجیره تامین، گمرک و انبار مرکزی بیلیون حساب"
          onError={() => setDayError(true)}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-60 lg:opacity-100 warehouse-day-img"
        />
      )}

      {!nightError && (
        <img
          src={STITCH_IMAGES.warehouseNightDesktop}
          alt="نمای سه‌بعدی ایزومتریک زنجیره تامین در شب"
          onError={() => setNightError(true)}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-95 lg:opacity-100 warehouse-night-img"
        />
      )}

      <div
        className={`absolute inset-0 warehouse-bg-scrim ${
          isOverview
            ? 'bg-gradient-to-b from-surface/75 via-transparent to-surface/35'
            : 'bg-gradient-to-b from-surface/80 via-surface/45 to-surface/65'
        }`}
      />
    </div>
  );
};
