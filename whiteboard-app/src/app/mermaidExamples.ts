// Mermaid cheat sheet. What it promises was checked in the browser against Excalidraw 0.18
// (@excalidraw/mermaid-to-excalidraw 2.2.2 with Mermaid 11): flowcharts and sequence diagrams
// become editable shapes. Class, ER and state diagrams fail its conversion and, like every other
// type, come in as a picture; so do flowcharts with subgraphs. The E2E test inserts every example.

export interface Example {
  title: string
  about: string
  code: string
}

export const EDITABLE: Example[] = [
  {
    title: 'Flowchart',
    about: 'Steps and decisions. The most common diagram.',
    code: `flowchart TD
  Start([Start]) --> Login[Log in]
  Login --> Check{Password correct?}
  Check -->|Yes| Home(Dashboard)
  Check -->|No| Retry((Retry))
  Retry -.-> Login`,
  },
  {
    title: 'Flowchart with colours',
    about: 'style colours one shape: its fill, border colour and border width.',
    code: `flowchart LR
  Web[Web app] --> API[API]
  API ==> DB[Database]
  API -.-> Cache((Cache))
  style DB fill:#ffec99,stroke:#f08c00,stroke-width:3px
  style Cache fill:#b2f2bb`,
  },
  {
    title: 'Sequence diagram',
    about: 'Who sends what to whom, in time order.',
    code: `sequenceDiagram
  participant U as User
  participant A as App
  participant S as Server
  U->>A: Click Save
  A->>S: Send the notes
  S-->>A: Saved
  A-->>U: Show "Saved"
  Note over A,S: Retries when offline`,
  },
]

export const PICTURE: Example[] = [
  {
    title: 'Class diagram',
    about: 'Classes, their fields and methods, and how they relate.',
    code: `classDiagram
  class Animal {
    +String name
    +eat()
  }
  class Dog {
    +bark()
  }
  Animal <|-- Dog`,
  },
  {
    title: 'ER diagram',
    about: 'Database tables and how they connect.',
    code: `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE_ITEM : contains
  CUSTOMER {
    string name
    string email
  }`,
  },
  {
    title: 'State diagram',
    about: 'The states something moves through.',
    code: `stateDiagram-v2
  [*] --> Draft
  Draft --> Review : submit
  Review --> Published : approve
  Review --> Draft : changes requested
  Published --> [*]`,
  },
  {
    title: 'Pie chart',
    about: 'Parts of a whole.',
    code: `pie title Time spent this week
  "Study" : 45
  "Projects" : 30
  "Sleep" : 25`,
  },
  {
    title: 'Gantt chart',
    about: 'Tasks on a timeline.',
    code: `gantt
  title Exam plan
  dateFormat YYYY-MM-DD
  section Revision
  Chapters 1-3 :a1, 2026-01-05, 7d
  Chapters 4-6 :after a1, 7d
  section Practice
  Mock tests :2026-01-19, 5d`,
  },
  {
    title: 'Mind map',
    about: 'Ideas branching from one topic.',
    code: `mindmap
  root((System design))
    Scaling
      Load balancer
      Caching
    Storage
      SQL
      NoSQL`,
  },
  {
    title: 'Timeline',
    about: 'Events in order.',
    code: `timeline
  title Project
  Week 1 : Research
  Week 2 : Prototype
  Week 3 : Launch`,
  },
]

export const SHAPES: [string, string][] = [
  ['A[Text]', 'Rectangle'],
  ['A(Text)', 'Rounded rectangle'],
  ['A([Text])', 'Pill (rounded rectangle)'],
  ['A((Text))', 'Circle'],
  ['A(((Text)))', 'Double circle'],
  ['A{Text}', 'Diamond, for a decision'],
  ['Other shapes, e.g. A[(Text)] or A{{Text}}', 'Rectangle'],
]

export const ARROWS: [string, string][] = [
  ['A --> B', 'Arrow'],
  ['A --- B', 'Line without an arrowhead'],
  ['A -.-> B', 'Dashed arrow'],
  ['A ==> B', 'Thick arrow'],
  ['A -->|label| B', 'Arrow with a label'],
  ['A --o B', 'Ends in a circle'],
  ['A --x B', 'Ends in a bar'],
  ['A <--> B', 'Arrowheads at both ends'],
]

export const DIRECTIONS: [string, string][] = [
  ['flowchart TD', 'Top to bottom'],
  ['flowchart LR', 'Left to right'],
  ['flowchart BT', 'Bottom to top'],
  ['flowchart RL', 'Right to left'],
]
