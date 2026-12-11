const map = {
  title: 'The Lantern Coast',
  setting: 'the Lantern Coast',
  groupLabel: 'Guild',
  groupPlural: 'Guilds',
  allLabel: 'All guilds',
  groups: [
    { id: 'lighthouse', name: 'Lighthouse Keepers', short: 'Keepers', color: '#b7a4ec', industry: 'Navigation' },
    { id: 'harbor', name: 'Harbor Guild', short: 'Harbor', color: '#92c9e8', industry: 'Shipbuilding' },
    { id: 'weather', name: 'Weather Watch', short: 'Watch', color: '#c3d596', industry: 'Forecasting' }
  ],
  nodes: { 'Mira Vale': 'lighthouse', 'Tomas Reed': 'harbor', 'Edie Flint': 'lighthouse', 'Sami West': 'weather' },
  bios: { 'Mira Vale': 'Maintains the lantern that guides ships through the outer reef.' },
  chapters: [{ short: 'All eras' }, { short: 'Low tide' }, { short: 'The storm' }],
  stops: [
    { era: 1, title: 'A new lens', summary: 'Mira and Tomas install the replacement lens before the tide turns.' },
    { era: 2, title: 'A warning from shore', summary: 'Sami spots the storm and asks the lighthouse crew to guide the last ship in.' }
  ],
  records: [
    ['Mira Vale', 'Tomas Reed', '1', 'Works with', 1, false],
    ['Edie Flint', 'Mira Vale', '1', 'Trains', 1, true],
    ['Sami West', 'Mira Vale', '2', 'Warns', 2, false],
    ['Mira Vale', 'Tomas Reed', '2', 'Works with', 2, false]
  ]
};

window.AtlasWorld = map;
window.AtlasRules = {
  categories: { work: ['Collaboration', '#9ad9ef'], warning: ['Warning', '#eac896'], training: ['Mentorship', '#c4b1f1'] },
  definitions: new Map([
    ['Works with', { kind: 'work', direction: 'mutual', label: 'work together' }],
    ['Warns', { kind: 'warning', direction: 'forward', label: 'warns' }],
    ['Trains', { kind: 'training', direction: 'forward', label: 'trains' }]
  ])
};
