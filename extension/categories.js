// Sorts videos by keywords, on the user's computer. To tune it, edit the lists below.
// A word also matches its plural. On a tie, the earlier playlist wins.
(() => {
  const CATEGORIES = {
    'Govt Exams': 'ssc, cgl, chsl, upsc, ias, ibps, sbi po, sbipo, sbi clerk, rrb, ntpc, neet, jee, gate exam, government exam, govt exam, government job, govt job, competitive exam, bank exam, banking exam, quants, sat exam, civil services, gk gs, current affairs',
    'DSA & Coding Interviews': 'dsa, leetcode, data structure, algorithm, dynamic programming, coding interview, technical interview, python interview, sql interview, java interview, interview question, coding round, neetcode, striver, linked list, binary tree',
    'System Design & DevOps': 'system design, devops, docker, kubernetes, redis, kafka, aws, azure, google cloud, cloud service, cloud computing, database, postgres, postgresql, mongodb, pagination, microservice, load balancing, load balancer, caching, deployment, deploy, serverless, ci cd, github actions, networking, distributed system, software architecture, terraform, linux server',
    'Web Dev': 'web development, web developer, web dev, website, react, next js, nextjs, javascript, typescript, html, css, tailwind, node js, nodejs, express js, frontend, front end, backend, full stack, fullstack, mern, graphql, websocket, web app, fastapi, django, vue, angular, npm, devtools, http, rest api, api, localhost, shadcn, web performance',
    'AI': 'ai, artificial intelligence, machine learning, deep learning, llm, gpt, chatgpt, openai, claude, claude code, gemini ai, deepseek, generative ai, genai, gen ai, agentic, ai agent, ai engineer, ai tool, ai automation, n8n, rag, neural network, mlops, vibe coding, vibe coder, vibe coded, vibe code, prompt engineering, ml, langchain, hugging face, stable diffusion, midjourney',
    'Programming & CS': 'programming, programmer, python, java, kotlin, c programming, c++, rust, golang, sql, git, github, coding, code, computer science, cs50, cs50x, software, pandas, android app, app development, flutter, swiftui, compiler, filesystem, operating system, linux, arduino, raspberry pi, robot, hacking, ethical hacking, cybersecurity, cyber security, vpn, online privacy, discord bot, reddit bot, quantum computing, computers work, developer, assembly',
    'Jobs & Career': 'job, career, resume, résumé, tell me about yourself, linkedin, hired, hiring, get hired, placement, off campus, recruiter, interview, job interview, interview tip, interview advice, salary, lpa, remote job, freelancing, freelancer, freelance, fiverr, upwork, internship, fresher, portfolio, employer, cold email, tcs, infosys, software engineer, workplace, first job',
    'Money & Business': 'money, finance, financial, stock market, investing, investment, mutual fund, credit card, loan, tax, passive income, income, startup, business, entrepreneur, entrepreneurship, marketing, market anything, sales, side hustle, make money, earn money, economy, trading, crypto, bitcoin, real estate, budgeting, upi, million dollar, app idea, unprofitable',
    'Video & Content Creation': 'video editing, video editor, edit video, editing, premiere pro, after effects, davinci resolve, capcut, filmmaking, filmmaker, film direction, cinematic, cinematography, camera, camera gear, photography, videography, color grading, youtube channel, faceless channel, grow on youtube, content creator, content creation, youtuber, vlogging, lightroom, composition technique, 3d shorts, viral shorts, sound design, instagram reels, motion graphics',
    'Design & UI/UX': 'design, ui, ux, ui ux, ui design, ux design, graphic design, graphic designer, typography, figma, photoshop, illustrator, affinity, logo, color theory, motion design, product design, designer, canva, addictive app, gamified app',
    'Fitness & Grooming': 'workout, fitness, gym, muscle, abs, calisthenics, exercise, bodybuilding, weight loss, lose weight, fat loss, bulk, bulk up, lean, bigger arms, skinny, protein, diet, nutrition, yoga, stretching, running plan, skincare, skin care, debloat, jawline, haircut, hairstyle, hair, beard, grooming, glow up, looksmaxxing, makeup, gut health, wrists, physique, outfit, sunglasses, shades',
    'Mindset & Communication': 'productivity, productive, mindset, habit, discipline, focus, time management, manage your time, self improvement, self development, motivation, motivational, communication, public speaking, talk smarter, voice lesson, speak, speaking, presentation, confidence, meditation, mindfulness, happiness, anxiety, mental health, procrastination, neuroscientist, brain, psychology, stoicism, philosophy, study tip, how to study, daily routine, change your life, your 20s, your 30s, take a break, bored, stop thinking, life lesson',
    'Cooking & Food': 'recipe, cooking, cook, baking, bake, chef, kitchen, street food, food, biryani, chicken, pasta, cake, dessert, restaurant, meal prep, breakfast',
    'Music': 'official music video, official video, official audio, lyric video, lyrics, lyrical, song, music, album, remix, cover song, guitar, piano, playlist, lofi, lo fi, concert, singer, dj',
    'Gaming': 'gameplay, gaming, gamer, walkthrough, minecraft, gta, fortnite, valorant, bgmi, pubg, free fire, roblox, playstation, ps5, xbox, nintendo, esports, speedrun, let s play, elden ring',
    'Movies & Entertainment': 'full movie, movie, trailer, teaser, short film, web series, episode, anime, standup, stand up comedy, comedy, sitcom, netflix, bollywood, hollywood, film review, prank',
    'Science': 'science, physics, chemistry, biology, outer space, virus, nasa, isro, astronomy, universe, black hole, quantum, mathematics, math, maths, scientist, fiber optics, evolution, experiment, documentary',
    'Travel': 'travel, things to do, trip, travel vlog, travel guide, tourist, itinerary, backpacking, flight, hotel, places to visit, road trip, tourism',
    'Sports': 'cricket, football, soccer, ipl, nba, nfl, tennis, badminton, basketball, formula 1, f1, ufc, wwe, boxing, world cup, olympics, match highlights, highlights',
    'News & Politics': 'news, politics, election, parliament, geopolitics, breaking news, prime minister, president, debate',
    'Home & DIY': 'diy, woodworking, furniture, wooden table, makeover, room decor, home improvement, renovation, gardening, garden, home decor, interior design, cleaning, organization ideas, craft, crochet, sewing, plumbing',
    'Cars & Bikes': 'car, bike, motorcycle, suv, electric vehicle, test drive, car review, bike review, engine, royal enfield, tesla, supercar',
  };

  // A small hint only: uploaders often pick the wrong YouTube category. The rest are too broad to help.
  const YOUTUBE_CATEGORIES = {
    'Music': 'Music',
    'Gaming': 'Gaming',
    'Sports': 'Sports',
    'News & Politics': 'News & Politics',
    'Travel & Events': 'Travel',
    'Autos & Vehicles': 'Cars & Bikes',
    'Film & Animation': 'Movies & Entertainment',
    'Comedy': 'Movies & Entertainment',
  };

  // Turns punctuation into spaces so words can be matched whole, in any alphabet.
  const clean = (s) => ` ${(s ?? '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}+]+/gu, ' ').trim()} `;

  const RULES = Object.entries(CATEGORIES).map(([name, words]) => ({
    name,
    words: words.split(', ').map((w) => {
      const word = clean(w).trimEnd();
      return { forms: [`${word} `, `${word}s `, `${word}es `], weight: word.trim().includes(' ') ? 2 : 1 };
    }),
  }));

  // Returns the best playlist, and whether the user should double-check it.
  function classify({ title, tags = [], description = '', category = '' }) {
    const parts = [[clean(title), 4], [clean(tags.join(' , ')), 1], [clean(description), 0.5]];
    const scores = RULES.map(({ name, words }) => {
      let score = YOUTUBE_CATEGORIES[category] === name ? 2 : 0;
      for (const { forms, weight } of words) {
        for (const [text, value] of parts) if (forms.some((f) => text.includes(f))) score += value * weight;
      }
      return { name, score };
    }).sort((a, b) => b.score - a.score);
    const [best, second] = scores;
    if (best.score < 2) return { playlist: 'Misc', sure: false };
    return { playlist: best.name, sure: best.score >= 4 && best.score >= second.score * 1.5 };
  }

  globalThis.YtSorterCategories = { classify, names: [...Object.keys(CATEGORIES), 'Misc'] };
})();
