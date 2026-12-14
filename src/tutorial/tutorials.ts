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
  {
    id: 'iro-buba',
    title: 'Iro and buba in 3D',
    summary: 'A loose blouse sewn from four pieces over a wrapper tied at the waist: watch the two pieces of the outfit come together on the body.',
    replay: 'iro-buba',
    steps: [
      {
        title: 'Five pieces of cloth',
        text: 'The buba is a front, a back and two sleeves. The iro is one long rectangle of cloth, 1.8 m wide, with no seams at all. Every buba piece comes from the client’s measurements, with extra ease at the waist and hip so the blouse sits over the wrapper.',
        from: -2,
        to: -2,
      },
      {
        title: 'Wrapper first',
        text: 'The iro goes on first. It is wrapped round the body and its top edge is tucked and tied at the waist, so in the studio that edge is held in place while the rest of the cloth hangs. The buba pieces are placed round the chest and arms over it.',
        from: -2,
        to: 0,
      },
      {
        title: 'Sewing the buba',
        text: 'The shoulders and side seams close, then each sleeve is set into its armhole. The sleeve head is a little longer than the armhole, and that extra is eased in so the sleeve sits smoothly over the shoulder.',
        from: 0,
        to: 1,
      },
      {
        title: 'Two layers settle',
        text: 'The buba drops over the wrapper and the wrapper falls to the ankle. The blouse has to be wide enough at the hip to hang over the iro without pulling; if it were tight, you would see it ride up and crease.',
        from: 1,
        to: 3,
      },
      {
        title: 'Check the fit',
        text: 'Turn the figure to see the back and the side. Check that the buba hem clears the hip evenly, the sleeves end where the client wants them, and the iro hangs straight with its hem just off the floor.',
        from: 3,
        to: 6,
        spin: true,
      },
    ],
    tryIt: [
      { lesson: 'seams', label: 'Seams that sew together' },
      { lesson: 'allowances', label: 'Seam and hem allowances' },
      { lesson: 'fit', label: 'Fit it on the avatar' },
    ],
  },
];

export const tutorialById = (id: string) => TUTORIALS.find((t) => t.id === id);
