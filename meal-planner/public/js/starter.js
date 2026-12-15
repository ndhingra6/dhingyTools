// A few everyday recipes so a new planner isn't empty. They share onions,
// garlic, tomatoes and beans on purpose, so the shopping list shows how
// ingredients add up. Edit or delete them freely.
export const STARTER_RECIPES = [
  {
    id: 'starter-chili', name: 'Weeknight veggie chili', emoji: '🌶️', servings: 4, minutes: 40, tags: ['Vegetarian', 'Freezes well'],
    ingredients: `1 tbsp olive oil
1 onion, chopped
3 cloves garlic, minced
1 red bell pepper, diced
2 tsp chili powder
1 tsp ground cumin
2 cans black beans, drained
1 can kidney beans, drained
1 can diced tomatoes
1 cup vegetable broth
Salt to taste
Sour cream, for serving`,
    steps: `Soften the onion and pepper in the oil for 5 minutes, then add the garlic and spices for a minute.
Stir in the beans, tomatoes and broth. Simmer for 25 minutes, season and serve with sour cream.`,
  },
  {
    id: 'starter-tacos', name: 'Chicken tacos', emoji: '🌮', servings: 4, minutes: 25, tags: ['Quick'],
    ingredients: `1 lb chicken thighs
1 tbsp olive oil
2 tsp chili powder
1 tsp ground cumin
8 small corn tortillas
1 avocado
1/2 red onion, finely chopped
1 lime
1/2 bunch cilantro
1 cup shredded cheese
Salsa`,
    steps: `Rub the chicken with the oil and spices and cook in a hot pan for 6 to 7 minutes a side. Rest, then slice.
Warm the tortillas and fill with chicken, avocado, onion, cilantro, cheese and salsa. Squeeze lime over.`,
  },
  {
    id: 'starter-pasta', name: 'Tomato & spinach pasta', emoji: '🍝', servings: 4, minutes: 20, tags: ['Quick', 'Vegetarian'],
    ingredients: `400 g spaghetti
2 tbsp olive oil
2 cloves garlic, sliced
1 can crushed tomatoes
2 cups baby spinach
1/2 cup parmesan, grated
Salt and black pepper`,
    steps: `Cook the pasta. Meanwhile warm the garlic in the oil, add the tomatoes and simmer for 10 minutes.
Toss the pasta with the sauce and spinach until it wilts. Finish with parmesan and pepper.`,
  },
  {
    id: 'starter-traybake', name: 'Sheet-pan sausages & veg', emoji: '🥘', servings: 4, minutes: 45, tags: ['One pan'],
    ingredients: `8 sausages
2 sweet potatoes, cubed
1 red onion, cut in wedges
1 red bell pepper
2 tbsp olive oil
1 tsp smoked paprika
Salt and black pepper`,
    steps: `Heat the oven to 200 °C (400 °F). Toss everything on a tray and roast for 35 to 40 minutes, turning once.`,
  },
  {
    id: 'starter-oats', name: 'Overnight oats', emoji: '🥣', servings: 1, minutes: 5, tags: ['Breakfast', 'Make ahead'],
    ingredients: `1/2 cup rolled oats
1/2 cup milk
1/4 cup Greek yogurt
1 tsp honey
1/2 cup blueberries`,
    steps: `Stir the oats, milk, yogurt and honey together in a jar. Chill overnight and top with berries.`,
  },
  {
    id: 'starter-wraps', name: 'Hummus veggie wraps', emoji: '🥙', servings: 2, minutes: 10, tags: ['Lunch', 'Vegetarian', 'Quick'],
    ingredients: `2 large tortillas
4 tbsp hummus
1 cucumber
1 carrot, grated
1 cup baby spinach
1/4 cup feta`,
    steps: `Spread the hummus on the tortillas, pile on the vegetables and feta, and roll up tightly.`,
  },
];

// Rough US supermarket prices for the sample recipes' ingredients, so costs
// show from the start. Change them to match your store in Prices.
export const STARTER_PRICES = {
  'olive oil': { price: 9.99, qty: 500, unit: 'ml' },
  onion: { price: 0.99, qty: 1, unit: '' },
  garlic: { price: 0.6, qty: 10, unit: 'clove' },
  'red bell pepper': { price: 1.29, qty: 1, unit: '' },
  'chili powder': { price: 3.49, qty: 24, unit: 'tsp' },
  'ground cumin': { price: 3.99, qty: 24, unit: 'tsp' },
  'smoked paprika': { price: 4.49, qty: 24, unit: 'tsp' },
  'canned black beans': { price: 1.09, qty: 1, unit: 'can' },
  'canned kidney beans': { price: 1.09, qty: 1, unit: 'can' },
  'canned tomato': { price: 1.49, qty: 1, unit: 'can' },
  'vegetable broth': { price: 2.99, qty: 4, unit: 'cup' },
  'chicken thigh': { price: 3.99, qty: 1, unit: 'lb' },
  'corn tortilla': { price: 3.49, qty: 30, unit: '' },
  avocado: { price: 1.25, qty: 1, unit: '' },
  'red onion': { price: 1.19, qty: 1, unit: '' },
  lime: { price: 0.4, qty: 1, unit: '' },
  cilantro: { price: 0.99, qty: 1, unit: 'bunch' },
  'shredded cheese': { price: 3.99, qty: 2, unit: 'cup' },
  spaghetti: { price: 1.79, qty: 1, unit: 'lb' },
  'baby spinach': { price: 3.99, qty: 6, unit: 'cup' },
  parmesan: { price: 4.99, qty: 1, unit: 'cup' },
  sausage: { price: 4.99, qty: 6, unit: '' },
  'sweet potato': { price: 1.1, qty: 1, unit: '' },
  'rolled oats': { price: 4.49, qty: 15, unit: 'cup' },
  milk: { price: 3.99, qty: 1, unit: 'gallon' },
  'greek yogurt': { price: 5.49, qty: 4, unit: 'cup' },
  honey: { price: 6.99, qty: 24, unit: 'tbsp' },
  blueberries: { price: 3.99, qty: 1, unit: 'pint' },
  tortilla: { price: 3.29, qty: 8, unit: '' },
  hummus: { price: 3.99, qty: 20, unit: 'tbsp' },
  cucumber: { price: 0.79, qty: 1, unit: '' },
  carrot: { price: 0.25, qty: 1, unit: '' },
  feta: { price: 4.49, qty: 1, unit: 'cup' },
};
