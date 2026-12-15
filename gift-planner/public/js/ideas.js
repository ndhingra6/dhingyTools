// Gift suggestions from a person's interests, with no network or account.
// Each interest is matched to a category of tried-and-true gift ideas with
// typical US prices; anything unrecognised gets search ideas built from the
// interest itself. Every idea opens as an Amazon or Google Shopping search.
import { localRange } from './shop.js';

// [title, typical min USD, typical max USD, search query (defaults to title)]
const C = (label, keywords, ideas) => ({ label, keywords, ideas: ideas.map(([title, min, max, query]) => ({ title, min, max, query: query || title })) });

export const CATEGORIES = [
  C('Cooking', ['cooking', 'cook', 'chef', 'kitchen', 'foodie', 'food', 'recipes', 'home cook', 'culinary'], [
    ['Chef\'s knife', 40, 150, 'chef knife 8 inch'], ['Enameled cast-iron Dutch oven', 60, 350], ['Gourmet spice collection', 25, 60, 'gourmet spice gift set'],
    ['End-grain wooden cutting board', 40, 120], ['Cooking class or workshop', 60, 150, 'cooking class gift card'], ['Cookbook from a favourite chef', 20, 40, 'best cookbooks'],
    ['Finishing salts and olive oil set', 25, 60, 'olive oil gift set'], ['Instant-read meat thermometer', 20, 100],
  ]),
  C('Baking', ['baking', 'bake', 'baker', 'pastry', 'bread', 'sourdough', 'cakes', 'cookies'], [
    ['Sourdough starter kit with banneton', 25, 55, 'sourdough bread making kit banneton'], ['Stand mixer', 250, 500], ['Marble pastry board and rolling pin', 30, 80],
    ['Bakery-grade sheet pans', 20, 50, 'half sheet pans set'], ['Baking cookbook', 18, 40, 'baking cookbook'], ['Digital kitchen scale', 15, 40],
  ]),
  C('Coffee', ['coffee', 'espresso', 'latte', 'barista', 'cappuccino', 'cold brew'], [
    ['Burr coffee grinder', 50, 250], ['Pour-over coffee set', 25, 70, 'pour over coffee maker set'], ['Specialty coffee subscription', 30, 90, 'coffee subscription gift'],
    ['Gooseneck electric kettle', 40, 160], ['Handheld milk frother', 12, 40], ['Espresso machine', 150, 700], ['Double-walled glass mugs', 18, 40],
  ]),
  C('Tea', ['tea', 'matcha', 'chai', 'green tea', 'herbal tea', 'loose leaf'], [
    ['Loose-leaf tea sampler', 20, 60, 'loose leaf tea sampler gift set'], ['Cast-iron or glass teapot with infuser', 25, 70, 'teapot with infuser'], ['Matcha whisk set', 25, 60, 'matcha tea set whisk bowl'],
    ['Variable-temperature kettle', 50, 150, 'variable temperature electric kettle'], ['Tea subscription box', 25, 50], ['Honey tasting set', 20, 45],
  ]),
  C('Wine', ['wine', 'sommelier', 'vino', 'red wine', 'white wine', 'champagne'], [
    ['Electric wine opener and aerator set', 25, 60], ['Wine preservation system', 30, 200, 'wine preserver'], ['Crystal wine glasses (set)', 30, 120, 'crystal wine glasses set'],
    ['Wine aroma kit', 40, 100, 'wine aroma kit'], ['Wine tasting experience', 50, 150, 'wine tasting gift experience'], ['Wine atlas or guide book', 20, 45, 'wine folly book'],
  ]),
  C('Cocktails & spirits', ['cocktails', 'cocktail', 'mixology', 'whiskey', 'whisky', 'bourbon', 'gin', 'rum', 'tequila', 'mezcal', 'spirits', 'bartending'], [
    ['Cocktail shaker set', 25, 80, 'cocktail shaker bar set'], ['Whiskey glasses with stones', 25, 60, 'whiskey glasses gift set'], ['Clear-ice cube mold', 15, 40, 'clear ice cube maker'],
    ['Cocktail recipe book', 15, 35], ['Smoked cocktail kit', 30, 70, 'cocktail smoker kit'], ['Craft bitters sampler', 20, 45],
  ]),
  C('Beer', ['beer', 'craft beer', 'homebrew', 'homebrewing', 'brewing', 'ipa'], [
    ['Home brewing starter kit', 40, 120, 'home brewing kit beer'], ['Craft beer tasting glasses', 20, 50, 'craft beer glasses set'], ['Beer of the month club', 40, 90, 'beer of the month club gift'],
    ['Insulated growler', 30, 60], ['Personalised bottle opener', 15, 35, 'personalized bottle opener'],
  ]),
  C('Reading', ['reading', 'books', 'book', 'bookworm', 'novels', 'literature', 'fiction', 'book club', 'reader'], [
    ['E-reader', 100, 280, 'e-reader'], ['Book subscription box', 25, 50, 'book subscription box'], ['Rechargeable book light', 12, 30, 'book light rechargeable'],
    ['Leather bookmark set', 12, 30], ['Book embosser with their initials', 25, 60, 'personalized book embosser'], ['Reading pillow', 30, 80, 'reading pillow with arms'],
    ['Special edition of a favourite novel', 25, 80, 'special edition classic book'],
  ]),
  C('Writing & stationery', ['writing', 'writer', 'journaling', 'journal', 'stationery', 'pens', 'fountain pen', 'calligraphy', 'lettering', 'notebooks', 'poetry'], [
    ['Fountain pen', 25, 150], ['Leather-bound journal', 20, 60], ['Calligraphy starter kit', 20, 50],
    ['Premium notebook set', 15, 40, 'dot grid notebook set'], ['Wax seal kit', 20, 45], ['Desk organiser in wood or leather', 25, 70, 'desk organizer wood'],
  ]),
  C('Gardening', ['gardening', 'garden', 'gardener', 'plants', 'houseplants', 'succulents', 'flowers', 'herbs', 'growing', 'botany'], [
    ['Kneeling garden bench', 35, 70], ['Ergonomic garden tool set', 30, 80], ['Indoor herb garden', 40, 150, 'indoor smart herb garden'],
    ['Heirloom seed collection', 15, 40, 'heirloom seed gift set'], ['Leather gardening gloves', 15, 40], ['Self-watering planters', 20, 60], ['Gardening apron with pockets', 20, 45],
  ]),
  C('Hiking & camping', ['hiking', 'camping', 'outdoors', 'backpacking', 'trail', 'trekking', 'hiker', 'mountains', 'nature walks'], [
    ['Headlamp', 20, 60], ['Merino wool hiking socks', 18, 50], ['Packable down vest or jacket', 70, 250, 'packable down jacket'],
    ['Water filter bottle', 25, 60, 'filtered water bottle hiking'], ['Trekking poles', 30, 150], ['National parks map print', 25, 60, 'national parks map poster'],
    ['Backpacking stove', 30, 120], ['Hammock with straps', 30, 80, 'camping hammock'],
  ]),
  C('Running', ['running', 'runner', 'marathon', 'jogging', 'trail running', '5k', 'half marathon'], [
    ['GPS running watch', 150, 450], ['Running belt', 15, 35], ['Wireless sport earbuds', 50, 180],
    ['Foam roller or massage gun', 25, 150, 'massage gun'], ['Race medal display hanger', 20, 45, 'race medal display'], ['Reflective running vest', 15, 40],
  ]),
  C('Cycling', ['cycling', 'cyclist', 'bike', 'biking', 'mountain biking', 'road cycling', 'bicycle'], [
    ['Bike light set', 20, 70, 'rechargeable bike light set'], ['Bike multi-tool', 15, 45], ['Cycling jersey', 40, 120],
    ['Bike phone mount', 15, 40], ['Saddle bag', 15, 40, 'bike saddle bag'], ['Smart bike trainer', 250, 900],
  ]),
  C('Yoga & wellness', ['yoga', 'meditation', 'pilates', 'mindfulness', 'wellness', 'self care', 'self-care', 'spa', 'relaxation', 'sleep'], [
    ['Premium yoga mat', 40, 130], ['Meditation cushion', 30, 80, 'meditation cushion zafu'], ['Essential oil diffuser', 25, 60],
    ['Weighted blanket', 40, 150], ['Spa gift set', 25, 70, 'spa gift basket'], ['Silk sleep mask and pillowcase', 25, 80], ['Massage or spa day voucher', 80, 200, 'spa gift card'],
  ]),
  C('Fitness', ['fitness', 'gym', 'workout', 'weightlifting', 'lifting', 'crossfit', 'strength training', 'exercise', 'bodybuilding'], [
    ['Adjustable dumbbells', 100, 400], ['Insulated gym water bottle', 20, 45], ['Resistance band set', 15, 40],
    ['Gym bag', 30, 90], ['Smart scale', 25, 80], ['Massage gun', 50, 200],
  ]),
  C('Golf', ['golf', 'golfer', 'golfing'], [
    ['Golf rangefinder', 120, 350], ['Premium golf balls (dozen)', 30, 55, 'premium golf balls dozen'], ['Personalised divot tool and ball marker', 15, 40, 'personalized divot tool'],
    ['Putting mat', 30, 100, 'indoor putting green mat'], ['Golf towel and accessory set', 20, 45, 'golf accessories gift set'], ['Golf lesson voucher', 60, 150, 'golf lesson gift card'],
  ]),
  C('Racket sports', ['tennis', 'pickleball', 'padel', 'badminton', 'squash', 'table tennis', 'ping pong'], [
    ['Pickleball paddle set', 40, 150], ['Tennis racket dampener and overgrip set', 10, 25, 'tennis overgrip set'], ['Racket backpack', 40, 100, 'tennis backpack'],
    ['Ball machine rental or lessons', 50, 150, 'tennis lessons gift card'], ['Cooling towel and sweatbands', 12, 30],
  ]),
  C('Sports fan', ['sports', 'football', 'soccer', 'basketball', 'baseball', 'hockey', 'nfl', 'nba', 'mlb', 'nhl', 'premier league', 'cricket', 'rugby', 'f1', 'formula 1'], [
    ['Team jersey', 60, 150], ['Tickets to a game', 50, 250, 'game tickets gift card'], ['Stadium blanket in team colours', 25, 60, 'team fleece blanket'],
    ['Framed stadium print', 30, 90, 'stadium blueprint print'], ['Signed memorabilia', 80, 300, 'signed sports memorabilia'], ['Team-themed cap', 20, 40],
  ]),
  C('Beach & water', ['beach', 'swimming', 'swim', 'surfing', 'surf', 'snorkeling', 'diving', 'scuba', 'sailing', 'kayaking', 'paddleboarding'], [
    ['Sand-free beach towel', 20, 50], ['Waterproof phone pouch', 10, 25], ['Snorkel set', 30, 90],
    ['Waterproof Bluetooth speaker', 30, 120], ['Dry bag', 15, 40], ['Insulated beach cooler bag', 30, 80],
  ]),
  C('Snow sports', ['skiing', 'ski', 'snowboarding', 'snowboard', 'winter sports', 'ice skating'], [
    ['Heated gloves', 60, 200], ['Merino base layer', 50, 120, 'merino wool base layer'], ['Ski goggles', 40, 200],
    ['Hand warmers (reusable)', 20, 45, 'rechargeable hand warmer'], ['Neck gaiter', 15, 35], ['Ski or board tuning kit', 30, 80, 'ski tuning kit'],
  ]),
  C('Fishing', ['fishing', 'fly fishing', 'angling', 'angler'], [
    ['Fly-tying kit', 40, 120], ['Tackle box with lures', 25, 70, 'fishing tackle box kit'], ['Polarised fishing sunglasses', 25, 120, 'polarized fishing sunglasses'],
    ['Fishing multi-tool pliers', 20, 60, 'fishing pliers'], ['Telescopic travel rod', 40, 120, 'telescopic fishing rod'],
  ]),
  C('Climbing', ['climbing', 'rock climbing', 'bouldering', 'climber'], [
    ['Chalk bag and chalk', 15, 40, 'climbing chalk bag'], ['Climbing gym membership or passes', 50, 150, 'climbing gym gift card'], ['Hangboard', 40, 120],
    ['Climbing brush set', 10, 25], ['Guidebook for a local area', 20, 45, 'rock climbing guidebook'],
  ]),
  C('Martial arts & boxing', ['martial arts', 'karate', 'judo', 'taekwondo', 'jiu jitsu', 'bjj', 'boxing', 'kickboxing', 'mma', 'muay thai'], [
    ['Boxing gloves', 40, 120], ['Gear duffel bag', 30, 80, 'gym duffel bag'], ['Class pass at a local gym', 50, 150, 'martial arts class gift card'],
    ['Hand wraps and mouthguard set', 15, 35], ['Speed jump rope', 15, 35],
  ]),
  C('Photography', ['photography', 'photographer', 'camera', 'photos', 'film photography'], [
    ['Camera strap in leather', 25, 80], ['Travel tripod', 40, 180], ['Instant camera', 60, 150],
    ['Camera bag', 40, 150], ['Photo book printing voucher', 30, 70, 'photo book gift card'], ['Lens cleaning kit', 12, 30], ['Fast SD card', 15, 60, 'sd card 128gb'],
  ]),
  C('Music', ['music', 'vinyl', 'records', 'audiophile', 'concerts', 'music lover', 'jazz', 'hip hop', 'classical music', 'rock music'], [
    ['Noise-cancelling headphones', 100, 400], ['Turntable', 100, 400, 'record player turntable'], ['Vinyl record of a favourite album', 25, 45, 'vinyl record'],
    ['Record storage crate', 30, 80, 'vinyl record storage'], ['Concert tickets', 60, 250, 'concert tickets gift card'], ['Music streaming gift card', 30, 60],
  ]),
  C('Guitar', ['guitar', 'guitarist', 'bass guitar', 'electric guitar', 'acoustic guitar'], [
    ['Guitar pedal', 50, 200, 'guitar effects pedal'], ['Personalised guitar picks', 12, 30, 'custom guitar picks'], ['Clip-on tuner and capo set', 15, 35, 'guitar capo tuner set'],
    ['Wall-mount guitar hanger', 15, 40], ['Headphone guitar amp', 40, 100, 'headphone guitar amplifier'], ['Premium guitar strap', 25, 70],
  ]),
  C('Playing music', ['piano', 'keyboard', 'ukulele', 'drums', 'drummer', 'violin', 'singing', 'singer', 'musician', 'band', 'saxophone', 'flute'], [
    ['Lessons with a local teacher', 60, 200, 'music lessons gift card'], ['Digital metronome and tuner', 15, 35], ['Instrument stand', 20, 50],
    ['Studio headphones', 50, 150], ['Portable audio recorder', 70, 200], ['Sheet music folder or songbook', 15, 35, 'songbook'],
  ]),
  C('Art', ['art', 'artist', 'drawing', 'painting', 'sketching', 'watercolor', 'watercolour', 'illustration', 'acrylic', 'oil painting'], [
    ['Professional watercolour set', 30, 120, 'professional watercolor paint set'], ['Artist sketchbook set', 15, 40], ['Alcohol marker set', 30, 100],
    ['Tabletop easel', 30, 90], ['Museum membership', 60, 150, 'museum membership gift'], ['Drawing tablet', 60, 300], ['Art class voucher', 50, 150, 'art class gift card'],
  ]),
  C('Crafts', ['crafts', 'crafting', 'knitting', 'crochet', 'sewing', 'quilting', 'embroidery', 'cross stitch', 'yarn', 'macrame', 'scrapbooking'], [
    ['Merino yarn bundle', 25, 70, 'merino yarn gift set'], ['Interchangeable knitting needle set', 40, 120], ['Embroidery kit', 15, 40, 'modern embroidery kit'],
    ['Craft storage organiser', 25, 60, 'craft storage organizer'], ['Rotary cutter and mat set', 30, 70, 'rotary cutter mat set'], ['Project bag', 20, 45, 'knitting project bag'],
  ]),
  C('Pottery', ['pottery', 'ceramics', 'clay', 'ceramicist', 'wheel throwing'], [
    ['Pottery class or wheel session', 60, 150, 'pottery class gift card'], ['Pottery tool kit', 15, 40], ['Air-dry clay kit', 20, 50, 'air dry clay kit'],
    ['Book on glazes or pottery techniques', 20, 40, 'pottery book'], ['Mini pottery wheel', 70, 200, 'pottery wheel'], ['Apron in canvas or leather', 25, 70, 'pottery apron'],
  ]),
  C('Video games', ['gaming', 'video games', 'gamer', 'nintendo', 'playstation', 'xbox', 'pc gaming', 'switch', 'steam', 'esports'], [
    ['Gaming headset', 50, 180], ['Digital game store gift card', 25, 75, 'game gift card'], ['Extra wireless controller', 50, 80, 'wireless controller'],
    ['Mechanical keyboard', 60, 180], ['Controller charging dock', 20, 40], ['Ambient LED light bars', 30, 100, 'gaming light bars'], ['Video game art book', 25, 50],
  ]),
  C('Board games & puzzles', ['board games', 'board game', 'tabletop', 'puzzles', 'jigsaw', 'chess', 'card games', 'dnd', 'dungeons and dragons', 'crosswords', 'crossword', 'sudoku', 'word games', 'trivia'], [
    ['Award-winning strategy board game', 30, 70, 'best strategy board games'], ['1000-piece art jigsaw puzzle', 18, 35, '1000 piece puzzle'], ['Wooden chess set', 40, 150],
    ['Cooperative board game', 25, 60], ['Crossword puzzle book collection', 10, 25, 'crossword puzzle books'], ['Dice set and dice tray', 20, 50, 'dnd dice set tray'], ['Party card game', 15, 30],
  ]),
  C('Building toys', ['lego', 'legos', 'building blocks', 'model kits', 'model building', 'meccano', 'model trains'], [
    ['LEGO set in a favourite theme', 30, 150, 'lego set'], ['LEGO storage and display case', 20, 60, 'lego display case'], ['Botanical brick set', 40, 60, 'lego botanical'],
    ['Wooden model kit', 25, 70, '3d wooden puzzle model kit'], ['Light kit for a built set', 25, 60, 'lego light kit'],
  ]),
  C('Tech & gadgets', ['tech', 'gadgets', 'technology', 'electronics', 'smart home', 'techie', 'apple', 'android'], [
    ['Smart tracker tags', 25, 100, 'bluetooth item tracker'], ['Wireless charging stand', 25, 80], ['Portable power bank', 25, 80],
    ['Smart plug or smart bulb set', 20, 60], ['Compact Bluetooth speaker', 30, 120], ['Cable organiser travel case', 15, 35, 'tech organizer pouch'], ['Smart display', 70, 230],
  ]),
  C('Coding', ['coding', 'programming', 'programmer', 'developer', 'software', 'computers', 'engineering', 'electronics hobby', 'raspberry pi', 'arduino', 'robotics'], [
    ['Mechanical keyboard', 60, 180], ['Microcontroller starter kit', 30, 90, 'arduino starter kit'], ['Single-board computer kit', 60, 150, 'raspberry pi kit'],
    ['Monitor light bar', 30, 100], ['Desk mat', 15, 40, 'large desk mat'], ['Programming book', 30, 60, 'programming book'],
  ]),
  C('Movies & TV', ['movies', 'movie', 'film', 'cinema', 'tv', 'television', 'netflix', 'series', 'streaming', 'film buff'], [
    ['Streaming service gift card', 25, 100, 'streaming gift card'], ['Home cinema popcorn maker', 30, 70, 'popcorn machine'], ['Mini projector', 70, 300, 'portable projector'],
    ['Film trivia game', 20, 40, 'movie trivia game'], ['Cinema gift card', 25, 75, 'movie theater gift card'], ['Classic film poster print', 20, 60, 'classic movie poster'],
  ]),
  C('Travel', ['travel', 'traveling', 'travelling', 'traveler', 'adventure', 'wanderlust', 'backpacker', 'road trips', 'flying'], [
    ['Scratch-off world map', 25, 50], ['Packing cubes', 20, 45], ['Leather passport holder', 20, 60, 'personalized passport holder'],
    ['Carry-on suitcase', 100, 350], ['Travel neck pillow', 20, 60, 'memory foam travel pillow'], ['Universal travel adapter', 20, 45], ['Noise-cancelling earbuds', 80, 280],
  ]),
  C('Fashion', ['fashion', 'style', 'clothes', 'clothing', 'shoes', 'sneakers', 'streetwear', 'handbags', 'accessories'], [
    ['Cashmere scarf', 50, 200], ['Leather wallet or card holder', 30, 120], ['Silk scarf', 30, 120],
    ['Weekender bag', 60, 200], ['Sneaker cleaning kit', 15, 30], ['Sunglasses', 40, 180], ['Watch', 80, 350],
  ]),
  C('Jewellery', ['jewelry', 'jewellery', 'necklace', 'earrings', 'rings', 'bracelets'], [
    ['Birthstone necklace', 30, 150], ['Engraved bracelet', 25, 120, 'personalized bracelet'], ['Gold hoop earrings', 40, 200],
    ['Jewellery travel case', 20, 50, 'jewelry travel case'], ['Initial pendant', 30, 120, 'initial necklace'],
  ]),
  C('Beauty & skincare', ['beauty', 'skincare', 'skin care', 'makeup', 'cosmetics', 'nails', 'haircare', 'hair care'], [
    ['Skincare gift set', 30, 100], ['Silk pillowcase', 25, 80], ['Makeup brush set', 25, 80],
    ['LED makeup mirror', 30, 80, 'lighted makeup mirror'], ['Hair styling tool', 60, 300, 'hair styler'], ['Beauty advent or sampler box', 40, 100, 'beauty sampler box'],
  ]),
  C('Fragrance & candles', ['perfume', 'fragrance', 'cologne', 'candles', 'candle', 'scents', 'aromatherapy', 'home fragrance'], [
    ['Fragrance discovery set', 25, 80, 'perfume sampler set'], ['Luxury scented candle', 30, 90], ['Reed diffuser', 25, 60],
    ['Candle warmer lamp', 25, 50], ['Wick trimmer and snuffer set', 15, 35, 'candle accessory set'],
  ]),
  C('Home & decor', ['home decor', 'decor', 'interior design', 'interiors', 'home', 'cozy', 'cosy', 'hosting', 'entertaining', 'design'], [
    ['Chunky knit throw blanket', 40, 120], ['Linen tablecloth or napkin set', 30, 90, 'linen napkins set'], ['Serving board and knives', 30, 80, 'charcuterie board set'],
    ['Table lamp with a warm glow', 40, 150, 'ceramic table lamp'], ['Coffee-table book', 30, 70, 'coffee table book'], ['Framed art print', 30, 120], ['Indoor plant in a ceramic pot', 30, 80, 'potted plant gift'],
  ]),
  C('Dogs', ['dog', 'dogs', 'puppy', 'dog lover', 'dog mom', 'dog dad'], [
    ['Custom pet portrait', 40, 150, 'custom pet portrait'], ['Orthopaedic dog bed', 50, 150, 'orthopedic dog bed'], ['Puzzle feeder toy', 15, 35, 'dog puzzle toy'],
    ['Personalised collar and lead', 25, 70, 'personalized dog collar'], ['Dog treat subscription box', 25, 50, 'dog subscription box'], ['Dog-walking crossbody bag', 20, 50, 'dog walking bag'],
  ]),
  C('Cats', ['cat', 'cats', 'kitten', 'cat lover', 'cat mom', 'cat dad'], [
    ['Custom pet portrait', 40, 150, 'custom cat portrait'], ['Window perch for cats', 25, 50, 'cat window perch'], ['Interactive cat toy', 15, 40],
    ['Modern cat tree', 60, 200], ['Cat-themed mug or print', 15, 40, 'cat lover gifts'], ['Catnip garden kit', 10, 25],
  ]),
  C('Science & space', ['science', 'space', 'astronomy', 'stars', 'planets', 'physics', 'chemistry', 'biology', 'stem', 'nasa', 'rockets'], [
    ['Beginner telescope', 80, 300], ['Star projector night light', 25, 70, 'galaxy projector'], ['Moon lamp', 20, 45, '3d moon lamp'],
    ['Crystal growing or chemistry kit', 20, 50, 'science kit'], ['Planetarium tickets', 20, 60, 'planetarium tickets'], ['Popular-science book', 18, 35, 'popular science books'], ['Solar system model kit', 20, 50],
  ]),
  C('History', ['history', 'historian', 'ancient history', 'world war', 'genealogy', 'archaeology', 'museums'], [
    ['DNA ancestry test', 60, 120, 'dna ancestry test'], ['Historical atlas', 30, 70], ['Antique-style map print', 25, 80, 'vintage map print'],
    ['History documentary streaming gift', 30, 60, 'history streaming subscription'], ['Museum membership', 60, 150, 'museum membership gift'], ['Narrative history bestseller', 18, 35, 'best history books'],
  ]),
  C('Birds & nature', ['birds', 'birding', 'birdwatching', 'bird watching', 'wildlife', 'nature', 'naturalist'], [
    ['Compact binoculars', 60, 250], ['Window bird feeder', 20, 50], ['Field guide to local birds', 15, 30, 'bird field guide'],
    ['Smart bird feeder with camera', 100, 250, 'smart bird feeder camera'], ['Bird bath', 30, 90], ['Pressed-flower or nature journal', 15, 35, 'nature journal'],
  ]),
  C('DIY & woodworking', ['diy', 'woodworking', 'woodwork', 'tools', 'carpentry', 'home improvement', 'maker', 'handyman', 'metalworking', '3d printing'], [
    ['Cordless drill set', 70, 200], ['Precision screwdriver kit', 20, 50], ['Laser measure', 30, 80, 'laser distance measure'],
    ['Woodworking chisel set', 30, 100], ['Magnetic wristband for screws', 12, 25, 'magnetic wristband tools'], ['Leather tool apron', 30, 80], ['Rechargeable work light', 25, 60],
  ]),
  C('Cars', ['cars', 'car', 'driving', 'automotive', 'motorsport', 'racing', 'car enthusiast', 'motorcycles', 'motorcycle'], [
    ['Car detailing kit', 30, 80], ['Handheld car vacuum', 30, 90], ['Dash cam', 50, 200],
    ['Driving experience voucher', 100, 300, 'driving experience gift'], ['Car-themed coffee-table book', 25, 60, 'car coffee table book'], ['Phone mount for the car', 20, 50],
  ]),
  C('Sweets & snacks', ['chocolate', 'sweets', 'candy', 'snacks', 'desserts', 'sweet tooth', 'cheese', 'charcuterie', 'gourmet'], [
    ['Artisan chocolate box', 25, 70, 'artisan chocolate gift box'], ['Gourmet snack basket', 35, 90, 'gourmet gift basket'], ['Cheese of the month club', 50, 120, 'cheese of the month club'],
    ['International snack box', 30, 60, 'international snack box'], ['Hot chocolate gift set', 20, 45], ['Fondue set', 30, 70],
  ]),
  C('Grilling', ['bbq', 'barbecue', 'grilling', 'grill', 'smoking meat', 'smoker', 'pitmaster'], [
    ['Wireless meat thermometer', 40, 120], ['BBQ tool set', 30, 80, 'bbq grill tool set'], ['Rub and sauce collection', 20, 50, 'bbq rub gift set'],
    ['Smoking wood chips sampler', 15, 35], ['Pizza oven', 200, 500, 'outdoor pizza oven'], ['Grill basket', 15, 40],
  ]),
  C('Dance', ['dance', 'dancing', 'ballet', 'dancer', 'salsa', 'ballroom'], [
    ['Dance class pass', 40, 150, 'dance class gift card'], ['Dance bag', 25, 60], ['Ballet-themed jewellery', 20, 60, 'ballet necklace'],
    ['Wireless speaker for practice', 30, 120, 'portable bluetooth speaker'], ['Show tickets', 50, 200, 'ballet tickets gift card'],
  ]),
  C('Anime & comics', ['anime', 'manga', 'comics', 'comic books', 'graphic novels', 'superheroes', 'superhero', 'marvel', 'dc comics', 'cosplay'], [
    ['Manga box set', 30, 90], ['Graphic novel collection', 20, 60, 'graphic novel'], ['Collectible figure', 20, 80, 'anime figure'],
    ['Art book from a favourite series', 25, 60, 'anime art book'], ['Comic shop gift card', 25, 75, 'comic book gift card'],
  ]),
  C('Dinosaurs', ['dinosaur', 'dinosaurs', 'fossils', 'paleontology', 'jurassic'], [
    ['Fossil dig kit', 15, 35, 'dinosaur fossil dig kit'], ['Glow-in-the-dark dinosaur skeleton', 15, 40, 'dinosaur skeleton model kit'], ['Dinosaur encyclopedia', 15, 35, 'dinosaur encyclopedia kids'],
    ['Remote-control dinosaur', 25, 60, 'remote control dinosaur'], ['Dinosaur bedding set', 30, 70, 'dinosaur bedding'], ['Museum of natural history tickets', 20, 60, 'natural history museum tickets'],
  ]),
  C('Trains & vehicles', ['trains', 'train', 'trucks', 'vehicles', 'construction vehicles', 'planes', 'aeroplanes', 'airplanes'], [
    ['Wooden train set', 30, 100], ['Remote-control car', 25, 80, 'rc car kids'], ['Construction vehicle play set', 20, 60],
    ['Model plane kit', 20, 50, 'model airplane kit kids'], ['Vehicle picture book', 10, 20, 'trucks book kids'],
  ]),
  C('Arts & crafts for kids', ['kids crafts', 'slime', 'coloring', 'colouring', 'stickers', 'unicorns', 'unicorn', 'princess', 'princesses', 'fairies'], [
    ['Craft kit', 15, 40, 'kids craft kit'], ['Jewellery-making kit', 15, 35, 'kids jewelry making kit'], ['Colouring set in a carry case', 20, 45, 'kids art set case'],
    ['Sticker book collection', 10, 25, 'sticker activity book'], ['Dress-up costume', 20, 45, 'kids dress up costume'],
  ]),
  C('Learning & languages', ['languages', 'language learning', 'learning', 'spanish', 'french', 'japanese', 'german', 'italian', 'education', 'podcasts', 'trivia nights'], [
    ['Online course subscription', 60, 200, 'online learning subscription gift'], ['Language flashcard set', 15, 35, 'language flashcards'], ['Graded reader set', 20, 50, 'graded readers'],
    ['Smart speaker', 40, 100], ['Brain-teaser puzzle set', 15, 35, 'brain teaser puzzles'],
  ]),
  C('Sustainability', ['sustainability', 'eco', 'zero waste', 'environment', 'eco friendly', 'eco-friendly', 'green living', 'composting'], [
    ['Reusable food wrap set', 15, 30, 'beeswax wraps'], ['Countertop compost bin', 25, 60], ['Insulated reusable bottle', 25, 45],
    ['Solar power bank', 30, 70], ['Tree planting gift', 20, 60, 'plant a tree gift'], ['Refillable cleaning kit', 25, 50, 'refillable cleaning products kit'],
  ]),
  C('Productivity', ['productivity', 'organization', 'organisation', 'planning', 'planner', 'work from home', 'office', 'minimalism'], [
    ['Weekly planner', 20, 45, '2027 planner'], ['Desk organiser', 25, 70, 'desk organizer'], ['Ergonomic laptop stand', 25, 70],
    ['Focus timer', 15, 35, 'visual focus timer'], ['Smart notebook', 25, 40, 'reusable smart notebook'], ['Desk lamp', 30, 100, 'led desk lamp'],
  ]),
  C('New parents', ['new parent', 'new parents', 'new mom', 'new mum', 'new dad', 'baby', 'newborn', 'parenting'], [
    ['Meal delivery gift card', 50, 150, 'meal delivery gift card'], ['Baby memory book', 20, 45], ['Smart baby monitor', 80, 250],
    ['Cosy robe and slippers', 50, 120, 'cozy robe'], ['Handprint and footprint kit', 15, 35, 'baby handprint kit'], ['Muslin swaddle set', 20, 50],
  ]),
];

/** Categories that aren't for children. */
const ADULT_ONLY = new Set(['Wine', 'Cocktails & spirits', 'Beer']);
export const isAdultOnly = cat => ADULT_ONLY.has(cat?.label);

/** Ideas by age, shown first for anyone under 18 with a birth year. */
export const AGE_BANDS = [
  C('Babies and toddlers', [], [
    ['Stacking and sorting toy', 10, 30, 'stacking toy toddler'], ['Board book collection', 15, 35, 'board books set toddler'], ['Push-along walker', 30, 70, 'baby push walker'],
    ['Soft activity cube', 20, 45, 'baby activity cube'], ['Bath toy set', 10, 25, 'toddler bath toys'], ['Wooden shape sorter', 15, 35],
  ]),
  C('Ages 3 to 5', [], [
    ['Magnetic building tiles', 30, 80, 'magnetic tiles kids'], ['Balance bike', 50, 130], ['Dress-up costume set', 20, 45, 'kids dress up costumes'],
    ['Picture book bundle', 20, 45, 'picture books ages 3-5'], ['Play kitchen food set', 20, 50, 'play food set'], ['Kids\' art easel', 40, 90, 'kids art easel'],
  ]),
  C('Ages 6 to 8', [], [
    ['Science experiment kit', 20, 45, 'science kit ages 6-8'], ['Kids\' digital camera', 30, 60, 'kids camera'], ['Scooter with light-up wheels', 40, 90, 'kids scooter light up wheels'],
    ['Chapter book box set', 20, 45, 'chapter books box set ages 6-8'], ['Family board game for kids', 15, 35, 'family board game ages 6+'], ['LEGO set for ages 6+', 20, 60, 'lego ages 6+'],
  ]),
  C('Ages 9 to 12', [], [
    ['Coding robot kit', 50, 130, 'coding robot kids 9-12'], ['Beginner telescope', 60, 150, 'beginner telescope kids'], ['Graphic novel series', 25, 60, 'graphic novels ages 9-12'],
    ['Walkie-talkies', 20, 45, 'kids walkie talkies long range'], ['Rock tumbler kit', 40, 90], ['Friendship bracelet or craft kit', 15, 35, 'craft kit ages 9-12'],
    ['LEGO Technic set', 40, 120, 'lego technic ages 9+'],
  ]),
  C('Teens', [], [
    ['Wireless earbuds', 30, 150, 'wireless earbuds teens'], ['Instant camera', 60, 130], ['LED strip lights for their room', 15, 40, 'led strip lights bedroom'],
    ['Portable Bluetooth speaker', 30, 100], ['Hoodie from a favourite brand', 40, 80, 'teen hoodie'], ['Gift card to a store they love', 25, 75, 'gift card teens'],
    ['Young-adult book series', 25, 60, 'young adult book box set'],
  ]),
];

/** The age band for an age, or null for adults and unknown ages. */
export function ageBand(age) {
  if (age == null || age < 0 || age >= 18) return null;
  return AGE_BANDS[age < 3 ? 0 : age < 6 ? 1 : age < 9 ? 2 : age < 13 ? 3 : 4];
}

/** Narrows a store search to the child's age, e.g. "fossil dig kit for 9 year old". */
export function forAge(query, age) {
  if (age == null || age >= 18 || /\b(kids?|toddler|baby|teens?|ages?)\b/i.test(query)) return query;
  if (age < 1) return `${query} for babies`;
  if (age >= 13) return `${query} for teens`;
  return `${query} for ${age} year old`;
}

/** Ideas that suit almost anyone; used when a person has no interests yet. */
export const GENERAL = C('Crowd-pleasers', [], [
  ['Cosy throw blanket', 30, 100, 'cozy throw blanket'], ['Luxury scented candle', 25, 80], ['Gourmet gift basket', 35, 100],
  ['Experience voucher (class, show or tasting)', 50, 150, 'experience gift card'], ['Personalised photo book', 25, 70, 'photo book'], ['Plush robe', 40, 110],
  ['Insulated travel mug', 20, 45], ['Bestselling novel', 15, 30, 'bestselling books'],
]);

/** Search ideas built from an interest that isn't in the library. */
const TEMPLATES = [
  ['{I} gift set', 20, 60, '{I} gift set'], ['A book about {I}', 15, 40, '{I} book'], ['{I} starter kit', 25, 80, '{I} starter kit'],
  ['Personalised {I} gift', 20, 60, 'personalized {I} gift'], ['{I}-themed art print', 20, 60, '{I} art print'], ['{I} accessories', 15, 50, '{I} accessories'],
  ['{I} T-shirt or hoodie', 20, 50, '{I} shirt'], ['A {I} class or experience', 40, 150, '{I} class gift'],
];

// ---------- Matching ----------

export function normalize(s) {
  return String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
const singular = w => (w.length > 3 && w.endsWith('ies') ? `${w.slice(0, -3)}y`
  : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const stem = s => normalize(s).split(' ').map(singular).join(' ');
const hasPhrase = (text, phrase) => ` ${text} `.includes(` ${phrase} `);

/** The best-matching category for one interest, or null. */
export function matchInterest(interest) {
  const I = stem(interest);
  if (!I) return null;
  const iWords = I.split(' ');
  let best = null;
  let bestScore = 0;
  for (const cat of CATEGORIES) {
    for (const kw of cat.keywords) {
      const K = stem(kw);
      let score = 0;
      if (I === K) score = 100;
      else if (hasPhrase(I, K)) score = 70 + K.length;           // "trail running" contains "running"
      else if (hasPhrase(K, I) && I.length >= 4) score = 50 + I.length; // "jigsaw" in "jigsaw puzzles"
      else if (iWords.some(w => w.length >= 4 && K.split(' ').includes(w))) score = 40;
      if (score > bestScore) { bestScore = score; best = cat; }
    }
  }
  return bestScore >= 40 ? best : null;
}

// Capitalise only an all-lowercase interest, so "iPhone" or "NASA" stay as typed.
const capFirst = s => (s === s.toLowerCase() ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const fill = (t, interest) => t.replace(/\{I\}/g, interest);

function fromTemplates(interest) {
  return TEMPLATES.map(([title, min, max, query]) => {
    const t = fill(title, interest);
    return { title: t.startsWith(interest) ? capFirst(interest) + t.slice(interest.length) : t, min, max, query: fill(query, interest), generic: true };
  });
}

/**
 * How an idea sits against a budget: 'fits' when its typical range starts
 * at or under the budget, 'over' when even the cheapest is above it.
 */
export function budgetFit(min, max, budget) {
  if (!(budget > 0)) return 'unknown';
  if (max <= budget) return 'fits';
  if (min <= budget) return 'partly';
  return 'over';
}

/** The price range to search: the typical range, capped at the budget. */
export function searchRange(min, max, budget) {
  if (budget > 0 && min <= budget) return [min, Math.min(max, budget)];
  return [min, max];
}

const FIT_ORDER = { fits: 0, partly: 1, unknown: 1, over: 2 };

function priced(ideas, { budget, region, taken, age }) {
  return ideas
    .filter(i => !taken.has(normalize(i.title)))
    .map((idea, order) => {
      const [min, max] = localRange([idea.min, idea.max], region);
      const fit = budgetFit(min, max, budget);
      return { ...idea, query: forAge(idea.query, age), min, max, fit, range: searchRange(min, max, budget), order };
    })
    .sort((a, b) => FIT_ORDER[a.fit] - FIT_ORDER[b.fit] || a.order - b.order);
}

/**
 * Suggestions for a person, grouped by interest.
 * Returns [{ interest, category, generic, age?, hidden, ideas: [{ title, query, min, max, fit, range }] }].
 * Prices are converted to the region's currency; `budget` is in that currency.
 *   exclude:   titles already saved (left out).
 *   dismissed: titles marked "Not for them" (left out; a group that has lost
 *              half its ideas this way moves to the end, so the list learns).
 *   age:       a child's age: adds an age group first, aims searches at
 *              that age and leaves out adults-only categories.
 */
export function suggestionsFor(interests, { budget = null, region = 'us', exclude = [], dismissed = [], age = null } = {}) {
  const saved = new Set(exclude.map(normalize));
  const gone = new Set(dismissed.map(normalize));
  const taken = new Set([...saved, ...gone]);
  const kid = age != null && age < 18;
  const groups = [];
  const band = kid ? ageBand(age) : null;
  if (band) {
    const ideas = priced(band.ideas, { budget, region, taken, age: null });
    groups.push({ interest: age === 0 ? 'Right for a baby' : `Right for age ${age}`, category: band.label, generic: false, age: true, hidden: band.ideas.filter(i => gone.has(normalize(i.title))).length, ideas });
  }
  const list = interests.length ? interests : (band ? [] : [null]);
  for (const interest of list) {
    const cat = interest == null ? GENERAL : matchInterest(interest);
    if (kid && isAdultOnly(cat)) continue;
    const base = cat ? cat.ideas : fromTemplates(interest);
    const ideas = priced(base, { budget, region, taken, age: kid ? age : null });
    const hidden = base.filter(i => gone.has(normalize(i.title))).length;
    groups.push({ interest: interest ?? cat.label, category: cat ? cat.label : null, generic: !cat, hidden, total: base.length, ideas });
  }
  // Groups you've turned down a lot sink to the bottom; empty ones go.
  const sinks = g => !g.age && g.total && g.hidden * 2 >= g.total;
  return groups.filter(g => g.ideas.length).sort((a, b) => sinks(a) - sinks(b));
}
