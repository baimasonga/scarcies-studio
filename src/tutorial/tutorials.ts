// The online tutorials: short steps over a recorded 3D drape, each step playing part
// of the replay, ending in "try it" links that open a lesson in the studio.

export interface TutorialStep {
  title: string;
  text: string;
  /** replay seconds this step plays from and to (see src/tutorial/replay.ts) */
  from: number;
  to: number;
  /** turn slowly round the figure while the step shows */
  spin?: boolean;
}

export interface Tutorial {
  id: string;
  title: string;
  summary: string;
  /** which recorded replay it plays (src/tutorial/data/<replay>.replay.json) */
  replay: string;
  steps: TutorialStep[];
  /** lessons in the studio to practise with (ids from src/learn/lessons.ts) */
  tryIt: { lesson: string; label: string }[];
}

export const TUTORIALS: Tutorial[] = [
  {
    id: 'kaftan',
    title: 'Sew a kaftan in 3D',
    summary: 'From flat pieces to a finished drape: how a classic kaftan goes together and hangs on the body.',
    replay: 'kaftan',
    steps: [
      {
        title: 'Four pieces of cloth',
        text: 'A classic kaftan is cut as a front, a back and two sleeves. Each piece was drafted from the client’s measurements, with room to move (ease) added to the chest and hip.',
        from: -2,
        to: -2,
      },
      {
        title: 'Placed around the body',
        text: 'Before sewing, each piece is held where it will hang: the front before the body, the back behind it, a sleeve along each arm. The arms are held out so the sleeves can settle.',
        from: -2,
        to: 0,
      },
      {
        title: 'Sewing the seams',
        text: 'The shoulder seams, the side seams and the sleeve seams are pulled closed, edge to edge. Seams only close neatly when the two edges are the same length, which is why tailors walk their seams before sewing.',
        from: 0,
        to: 1,
      },
      {
        title: 'The cloth drops',
        text: 'Now gravity takes over. The cotton falls from the shoulders, the hem swings and the sleeves hang from the arms. A stiffer cloth would stand away from the body; a softer one would cling.',
        from: 1,
        to: 3,
      },
      {
        title: 'Check the fit',
        text: 'The garment comes to rest. Turn the figure with a finger or the mouse to see the back and the side. Look for pulling across the chest, a hem that dips, or sleeves that are too long.',
        from: 3,
        to: 6,
        spin: true,
      },
    ],
    tryIt: [
      { lesson: 'measure', label: 'Take your client’s measurements' },
      { lesson: 'ease', label: 'The block and ease' },
      { lesson: 'reshape', label: 'Change lengths with Reshape' },
    ],
  },
];

export const tutorialById = (id: string) => TUTORIALS.find((t) => t.id === id);
