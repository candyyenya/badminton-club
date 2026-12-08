export const sample = {
  accounts: [
    { id: 'acct-1', name: '示範共用帳戶', kind: 'member' },
    { id: 'acct-2', name: '示範個人帳戶', kind: 'member' },
    { id: 'acct-3', name: '臨打預繳帳戶', kind: 'guest' }
  ],
  people: [
    { id: 'person-1', name: '林小羽', kind: 'member', account: 'acct-1' },
    { id: 'person-2', name: '許小拍', kind: 'member', account: 'acct-1' },
    { id: 'person-3', name: '周小球', kind: 'member', account: 'acct-2' },
    { id: 'person-4', name: '陳小風', kind: 'guest', account: 'acct-3' }
  ],
  entries: [
    { id: 'entry-1', day: '2026-12-01', type: 'deposit', account: 'acct-1', amount: 3000 },
    { id: 'entry-2', day: '2026-12-01', type: 'deposit', account: 'acct-2', amount: 300 },
    { id: 'entry-3', day: '2026-12-01', type: 'deposit', account: 'acct-3', amount: 500 },
    { id: 'entry-4', day: '2026-12-02', type: 'venueTopup', amount: 2000 },
    { id: 'entry-5', day: '2026-12-02', type: 'venueBonus', amount: 300 }
  ],
  batches: [{ id: 'batch-1', day: '2026-12-02', name: '練習用羽球', quantity: 12, paid: 960 }],
  events: [
    { id: 'event-1', day: '2026-12-03', name: '週四例行團練', status: 'settled', venue: 800, source: 'venue',
      payments: [
        { person: 'person-1' }, { person: 'person-2' }, { person: 'person-3' },
        { person: 'person-4', method: 'cash', amount: 260 }
      ], usage: [{ batch: 'batch-1', quantity: 2 }] },
    { id: 'event-2', day: '2026-12-10', name: '週四例行團練', status: 'pending', venue: 800, source: 'venue', payments: [], usage: [] }
  ]
}
