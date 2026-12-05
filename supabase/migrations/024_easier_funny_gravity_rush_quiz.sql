-- Swap Gravity Rush's heavy orbital-mechanics diagnostic bank for a lighter,
-- goofier set of space-themed questions. The quiz only appears after a missed
-- landing, so keep the questions easy and fun.
UPDATE public.question_bank
SET public_payload = jsonb_set(
  public_payload,
  '{diagnostic_questions}',
  $bank$[
    {
      "planet": "earth",
      "q": "Your lander is falling. Which way does gravity pull it?",
      "options": ["Up into space", "Down toward the ground", "Sideways toward snacks", "Gravity is a myth"],
      "correct": 1,
      "explanation": "Gravity pulls things down toward the ground. It has never once missed."
    },
    {
      "planet": "earth",
      "q": "You drop a wrench and a bowling ball on Earth with no air. Which lands first?",
      "options": ["The wrench", "The bowling ball", "They land together", "Whichever looks cooler"],
      "correct": 2,
      "explanation": "Same gravity means same acceleration, so they land together. Galileo's classic party trick."
    },
    {
      "planet": "moon",
      "q": "The Moon has about 1/6 of Earth's gravity. How would you feel there?",
      "options": ["Six times heavier", "Exactly the same", "Lighter, like a space kangaroo", "You would float away forever"],
      "correct": 2,
      "explanation": "With only about 1/6 of Earth's gravity, every hop turns into a moon bounce."
    },
    {
      "planet": "moon",
      "q": "Why do astronauts bounce around on the Moon?",
      "options": ["Spring-loaded boots", "Low gravity", "The Moon is a trampoline", "They are showing off"],
      "correct": 1,
      "explanation": "Low gravity means less pull, so each step lifts you higher and slower."
    },
    {
      "planet": "mars",
      "q": "What gives Mars its reddish color?",
      "options": ["Hot sauce", "Rusty iron dust", "Red traffic lights", "Mars is shy"],
      "correct": 1,
      "explanation": "Iron-rich dust rusts over time, painting the whole planet red."
    },
    {
      "planet": "mars",
      "q": "Gravity on Mars is weaker than on Earth. Your jump would be...",
      "options": ["Lower", "About the same", "Higher", "Stuck in mid-air"],
      "correct": 2,
      "explanation": "Less gravity means less pull, so you would jump higher on Mars."
    },
    {
      "planet": "jupiter",
      "q": "Jupiter is the biggest planet. What is its gravity like?",
      "options": ["Very weak", "About like Earth", "Really strong", "Jupiter has none"],
      "correct": 2,
      "explanation": "Jupiter is huge, so its gravity is really strong. Bring a sturdy lander."
    },
    {
      "planet": "jupiter",
      "q": "Jupiter is a gas giant. Can you land on a solid surface like Earth's?",
      "options": ["Yes, solid ground", "No, there is no solid surface", "Only on weekends", "Yes, but bring a jacket"],
      "correct": 1,
      "explanation": "Jupiter has no solid surface to stand on. It is gas and storms all the way down."
    },
    {
      "planet": "any",
      "q": "In the vacuum of space, what slows down a thrown ball?",
      "options": ["Nothing", "Air resistance", "Moon gravity", "The ball gets tired"],
      "correct": 0,
      "explanation": "With no air and no surface, the ball just keeps going. Space is a great place to bowl."
    },
    {
      "planet": "any",
      "q": "What do you call a spacecraft that completely misses the landing pad?",
      "options": ["A lost cause", "A miss-ion", "A pad-icure", "Gravity's fault"],
      "correct": 1,
      "explanation": "It is a miss-ion. It had one job and it missed it."
    },
    {
      "planet": "any",
      "q": "Which of these is a real thing astronauts eat in space?",
      "options": ["Freeze-dried ice cream", "Floating pizza", "Gravity soup", "Crater cookies"],
      "correct": 0,
      "explanation": "Freeze-dried ice cream is a real astronaut snack. Gravity soup would be a mess."
    },
    {
      "planet": "any",
      "q": "Why did the astronaut break up with the Moon?",
      "options": ["It needed space", "It kept orbiting other planets", "It had too many craters", "It never called back"],
      "correct": 0,
      "explanation": "It just needed some space. A whole lot of it."
    }
  ]$bank$::jsonb,
  true
)
WHERE puzzle_type = 'gravity_rush';
