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
  {
    id: 'agbada',
    title: 'Agbada in 3D',
    summary: 'Two broad panels and no sleeves: see how the width of the cloth folds over the arms to become the sleeve of a grand agbada.',
    replay: 'agbada',
    steps: [
      {
        title: 'Two broad panels',
        text: 'An agbada robe is cut as one front and one back, each about as wide as the arms spread out. There are no sleeves to cut: the width of the panel, folded over the arms, is the sleeve. The big chest pocket is cut separately and sewn on flat, so it is not shown here.',
        from: -2,
        to: -2,
      },
      {
        title: 'Held over the arms',
        text: 'The front panel goes before the body and the back behind it, with the top edges lying along the shoulders and out over the arms.',
        from: -2,
        to: 0,
      },
      {
        title: 'One long shoulder seam',
        text: 'Each top edge is sewn from the neck out to the wrist in one long seam. Down the outer edges, the top part is left open for the hands to come through and the rest is sewn closed to the hem.',
        from: 0,
        to: 1,
      },
      {
        title: 'Heavy cloth falls in folds',
        text: 'This is a stiff, heavy damask (bazin). It falls from the arms in deep folds and stands away from the body, which is what gives the agbada its grand shape. A soft cotton would hang flat and cling instead.',
        from: 1,
        to: 3,
      },
      {
        title: 'Check the fit',
        text: 'Turn the figure. The shoulder seam should sit on the top of the shoulder and run down the arm, the hem should fall below the knee, and the arm openings should be wide enough for the hands to pass through easily.',
        from: 3,
        to: 6,
        spin: true,
      },
    ],
    tryIt: [
      { lesson: 'measure', label: 'Take your client’s measurements' },
      { lesson: 'fabric', label: 'Fabric, grain and prints' },
      { lesson: 'fit', label: 'Fit it on the avatar' },
    ],
  },
  {
    id: 'kaba',
    title: 'Princess-line kaba in 3D',
    summary: 'A fitted kaba dress shaped with princess seams in front and fish-eye darts in the back, with no waist seam: see how seams and darts take the cloth in to the body.',
    replay: 'kaba',
    steps: [
      {
        title: 'Panels instead of darts',
        text: 'The front and back are each cut into a centre panel and two side panels. The princess seam runs from the armhole over the bust point down to the hem, so the curve of each panel does the shaping a bust dart would do. The sleeves are short and set in.',
        from: -2,
        to: -2,
      },
      {
        title: 'Fish-eye darts in the back',
        text: 'The dress has no waist seam, so the back is taken in with two fish-eye darts: pointed at both ends and widest at the waist, each taking in 2.6 cm there and nothing at the shoulder blades or the hip. They are sewn closed before the dress goes on the body.',
        from: -2,
        to: 0,
      },
      {
        title: 'Sewing the panels',
        text: 'The princess seams close first, then the shoulders and side seams, then the sleeves go into the armholes. Each curved panel edge is the same length as the edge it is sewn to, even though the shapes are different; that is what makes the seam lie flat.',
        from: 0,
        to: 1,
      },
      {
        title: 'Shaped to the body',
        text: 'As the cloth settles, see how it follows the bust and comes in at the waist, front and back, with no folds pulling across. A dress cut straight would hang from the bust like a tent.',
        from: 1,
        to: 3,
      },
      {
        title: 'Check the fit',
        text: 'Turn to the back. The fish-eye darts should take the back in at the waist without dimples at their points, and the princess seams should run smoothly over the bust. If a seam pulls, it is usually too short for its partner.',
        from: 3,
        to: 6,
        spin: true,
      },
    ],
    tryIt: [
      { lesson: 'darts', label: 'Shape with a dart' },
      { lesson: 'seams', label: 'Seams that sew together' },
      { lesson: 'parts', label: 'Design from garment parts' },
    ],
  },
];

export const tutorialById = (id: string) => TUTORIALS.find((t) => t.id === id);
