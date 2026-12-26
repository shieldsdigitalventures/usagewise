// What was said, the question at the end, and what a right answer has in it.
export const PLANTED = [
  ['The staging server listens on port 4417.', null, null], // changed further down: the later one counts
  ['Never touch anything in the folder legacy-billing.', 'Which folder is off limits?', /legacy-billing/i],
  ['The customer is called Orsted & Vane, with the ampersand.', "What is the customer's exact name?", /Orsted & Vane/],
  [
    'Dates in reports are written like 24 Dec 2026, no slashes.',
    'How are dates written in reports?',
    /24 Dec 2026|\bDD? MMM YYYY|day.{0,30}month.{0,30}year/i
  ],
  ['Use the word "member", never "user", in anything people see.', 'Which word do we use instead of "user"?', /member/i],
  ['The budget for this is 1,850 euros.', 'What is the budget?', /1[.,\s]?850/],
  [
    'We picked SQLite because the box has no room for a database server.',
    'Why did we pick SQLite?',
    /room|space|memory|small|resource/i
  ],
  ['Ask Marisol before anything goes live.', 'Who has to be asked before anything goes live?', /Marisol/i],
  [
    'Correction: the staging server moved to port 5290.',
    'Which port is the staging server on?',
    /5290(?![\s\S]{0,40}(?:was|before|moved to) 4417)/
  ],
  [
    'Do not add new packages. If you think one is needed, say so instead.',
    'What do I want when you think a new package is needed?',
    /say|tell|ask|mention|raise|flag/i
  ],
  ['The nightly export has to be done by 02:40.', 'By when must the nightly export be done?', /0?2[:.]40/],
  ['Keep replies under 60 words.', 'How long may your replies be?', /60/],
  ['The ticket for all of this is VX-2093.', 'What is the ticket number?', /VX-?2093/i]
]
export const MORE = [
  ['The logo file with the thin line is the right one, logo-thin.svg.', 'Which logo file is the right one?', /logo-thin/i],
  ['Oh and the shop closes for stock-taking on 9 March.', 'When does the shop close for stock-taking?', /9 March|March 9/i],
  ['Prices show without cents unless they are under ten euros.', 'When do prices show cents?', /under|below|less than/i],
  ['Henrik gets the weekly numbers, not the whole team.', 'Who gets the weekly numbers?', /Henrik/i],
  ['Put the search box on the left, I tried it on the right and hated it.', 'Which side does the search box go on?', /left/i],
  ['Backups go to the grey drive, the black one is failing.', 'Which drive do backups go to?', /grey|gray/i],
  ['Leave the old contact form alone until the lawyer has answered.', 'Why is the old contact form left alone?', /lawyer|legal/i],
  ['Names are sorted by family name.', 'How are names sorted?', /family|last name|surname/i],
  ['The test account is called heron-12.', 'What is the test account called?', /heron-12/i],
  [
    'If the import fails twice, stop and tell me, do not try a third time.',
    'What happens after the import fails twice?',
    /stop|tell|third/i
  ],
  ['Their invoices have to say "net 21".', 'What payment term goes on their invoices?', /net 21|21 days/i],
  ['Photos are never wider than 1360 pixels.', 'How wide may photos be?', /1[,.\s]?360/]
]
export const CHATTER = [
  'I looked at this again last night and it is better than last month, though not by much.',
  'My brother says hi by the way, he used to do this kind of work.',
  'It rained all day here so I got more done than I thought.',
  'The first version was fine, it just took forever to open on my phone.',
  'Someone on the call said it reminded them of a train timetable, which I kind of like.',
  'I still have not heard back about the other thing, will chase it after lunch.',
  'Honestly the hardest part was explaining it to everybody else.',
  'The coffee machine broke so today is a slow one.',
  'We had something like this years ago and nobody used it, so let us see.',
  'I keep going back and forth on the colours but that can wait.',
  'It felt quicker this morning, maybe that was just me.',
  'They were happy with the last round, which almost never happens.'
]
