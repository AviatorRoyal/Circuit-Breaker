import { useEffect } from 'react';
import { useGame, ALL_TOOLS } from './state/store';
import type { ToolId } from './core/types';
import { MainMenu, CampaignScreen, BriefingScreen, EquipmentScreen, ResultsScreen, StatsScreen, SettingsScreen, QrhScreen } from './ui/Screens';
import { Workspace } from './ui/Workspace';

const KEYMAP: Record<string, ToolId> = { m: 'dmm', o: 'scope', l: 'la', x: 'xray', t: 'thermal', i: 'micro', h: 'qrh', s: 'schematic', p: 'ide', n: 'notebook' };

export default function App() {
  const screen = useGame((s) => s.screen);

  // mission clock
  useEffect(() => {
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      const st = useGame.getState();
      if (st.screen === 'workspace') st.tick(dt);
    }, 200);
    return () => clearInterval(id);
  }, []);

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useGame.getState();
      const tgt = e.target as HTMLElement;
      const typing = tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable);
      if (st.screen !== 'workspace' || !st.run) return;
      if (e.key === 'Escape') {
        if (typing) { (tgt as HTMLElement).blur(); return; }
        if (st.laptop.open) { st.setLaptop(false); return; }
        const open = Object.entries(st.windows).filter(([, w]) => w?.open).sort((a, b) => b[1]!.z - a[1]!.z);
        if (open.length) st.closeTool(open[0][0] as ToolId);
        else st.setPaused(!st.run.paused);
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (st.run.paused || st.run.ended) return;
      if (e.key === 'Tab') {
        e.preventDefault();
        const open = ALL_TOOLS.filter((t) => st.windows[t.id]?.open).map((t) => t.id);
        if (!open.length) return;
        const top = open.sort((a, b) => (st.windows[b]!.z - st.windows[a]!.z))[0];
        const order = ALL_TOOLS.map((t) => t.id).filter((id) => open.includes(id));
        const next = order[(order.indexOf(top) + (e.shiftKey ? order.length - 1 : 1)) % order.length];
        st.focusTool(next);
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'k') { st.setLaptop(!st.laptop.open); return; }
      if (k === 'e') { st.togglePower(); return; }
      if (k === 'v') { st.setView({ mode: st.view.mode === 'pcb' ? 'schematic' : 'pcb' }); return; }
      if (k === ' ') { e.preventDefault(); if (st.run.mission.allowPause) st.setPaused(true); return; }
      const tool = KEYMAP[k];
      if (tool) {
        if (tool === 'ide') { st.openTool('ide'); return; }
        const w = st.windows[tool];
        if (w?.open) st.closeTool(tool);
        else st.openTool(tool);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  switch (screen) {
    case 'menu': return <MainMenu />;
    case 'campaign': return <CampaignScreen />;
    case 'briefing': return <BriefingScreen />;
    case 'equipment': return <EquipmentScreen />;
    case 'workspace': return <Workspace />;
    case 'results': return <ResultsScreen />;
    case 'stats': return <StatsScreen />;
    case 'settings': return <SettingsScreen />;
    case 'qrh': return <QrhScreen />;
  }
}
