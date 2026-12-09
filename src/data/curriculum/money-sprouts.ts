import type { Program } from './types';

export const moneySprouts: Program = {
  id: 'money-sprouts',
  name: 'Money Sprouts',
  tag: 'Elementary School · Ages 5–10',
  media: 'Stories + Activities',
  summary:
    'Short stories and hands-on activities that help kids ages 5 to 10 learn where money comes from, how to save it, and how to share it.',
  modules: [
    {
      slug: 'what-is-money',
      title: 'What Is Money?',
      desc: 'Understanding where money comes from, how we earn it, and why we use it instead of trading.',
      type: 'Story + Activity',
      lessons: [
        {
          slug: 'where-does-money-come-from',
          title: 'Where does money come from?',
          minutes: 7,
          body: [
            "Maya wanted a new book. Her mom said, \"We can buy it with money.\" Maya asked a big question: \"Where does money come from?\"",
            "Most grown-ups get money by working at a job. A teacher teaches, a baker bakes, and a nurse helps sick people feel better. In return, they get paid money for their work.",
            "Kids can get money too. Some kids get birthday money from family. Some kids earn a little money by doing extra chores or running a lemonade stand.",
            "Money does not grow on trees, and it does not come from a magic machine. It comes from people doing work and sharing what they make. That is why money is something to take care of.",
          ],
          keyPoints: [
            'Most people get money by working at a job.',
            'Kids can get money from gifts or by doing small jobs.',
            'Money comes from work, so it is worth taking care of.',
          ],
          activity:
            'Ask a grown-up in your home what job they do. Draw a picture of them at work. Under the picture, write or say one thing they do to earn money.',
          check: {
            question: 'How do most grown-ups get money?',
            options: ['It grows on trees', 'They work at a job', 'They find it on the ground'],
            answer: 1,
            explain: 'Most grown-ups earn money by doing work at a job.',
          },
          resources: [
            {
              label: 'Money as You Grow (CFPB)',
              href: 'https://www.consumerfinance.gov/consumer-tools/money-as-you-grow/',
            },
          ],
        },
        {
          slug: 'coins-and-bills',
          title: "Coins & bills — what's the difference?",
          minutes: 8,
          body: [
            "Money comes in two kinds: coins and bills. Coins are small, round, and made of metal. Bills are made of special paper and are flat and light.",
            "In the United States, each coin has a different value. A penny is worth 1 cent. A nickel is worth 5 cents, a dime is worth 10 cents, and a quarter is worth 25 cents.",
            "Here is a fun surprise: the dime is smaller than the nickel, but it is worth more! Size does not always tell you how much a coin is worth. You have to look closely.",
            "Bills are worth more than most coins. A one-dollar bill is worth 100 cents. Coins are made by the U.S. Mint, and paper bills are printed by the Bureau of Engraving and Printing.",
          ],
          keyPoints: [
            'A penny is 1 cent, a nickel is 5 cents, a dime is 10 cents, and a quarter is 25 cents.',
            'A bigger coin is not always worth more.',
            'Coins are made by the U.S. Mint, and bills are printed by the Bureau of Engraving and Printing.',
          ],
          activity:
            'With a grown-up, put a penny, a nickel, a dime, and a quarter on the table. Line them up from smallest to biggest. Then line them up from least to most value. Are the lines the same?',
          check: {
            question: 'Which coin is worth 10 cents?',
            options: ['Dime', 'Nickel', 'Penny'],
            answer: 0,
            explain: 'A dime is worth 10 cents, even though it is smaller than a nickel.',
          },
          resources: [
            { label: 'U.S. Mint for Kids', href: 'https://www.usmint.gov/learn/kids' },
            { label: 'Bureau of Engraving and Printing', href: 'https://www.moneyfactory.gov' },
          ],
        },
        {
          slug: 'a-short-history-of-money',
          title: 'A short history of money',
          minutes: 8,
          body: [
            "A long, long time ago, there was no money. People traded instead. A farmer with apples might trade them to a fisher for some fish. This is called trading, or bartering.",
            "But trading can be tricky. What if the fisher does not want apples? Then the farmer has no way to get fish. People needed something everyone would accept.",
            "So people started using things like shells, beads, and salt to trade. Later, people began making metal coins. Much later, paper money was used too, because it is light and easy to carry.",
            "Today, people use coins, bills, and even cards or phones to pay. Money makes trading easier because everyone agrees on what it is worth.",
          ],
          keyPoints: [
            'Before money, people traded things they had for things they needed.',
            'Trading was hard when people did not want the same things.',
            'Money makes trading easier because everyone agrees on its value.',
          ],
          activity:
            'Play a trading game. Give each person three small toys or snacks. Try to trade to get something you want. Talk about it: was it easy or hard to find a good trade?',
          check: {
            question: 'Why did people start using money instead of trading?',
            options: [
              'Trading was too much fun',
              'Shells were too heavy',
              'Not everyone wanted the same things to trade',
            ],
            answer: 2,
            explain: 'Trading only works when both people want what the other has. Money solves that problem.',
          },
        },
      ],
    },
    {
      slug: 'earning-and-working',
      title: 'Earning & Working',
      desc: 'How people earn money through jobs, chores, and creative work — and why effort matters.',
      type: 'Story + Quiz',
      lessons: [
        {
          slug: 'jobs-people-do',
          title: 'Jobs people do',
          minutes: 6,
          body: [
            "There are so many jobs in the world! Firefighters keep us safe. Farmers grow our food. Mail carriers bring letters and packages to our homes.",
            "Every job helps someone. A doctor helps people stay healthy. A builder makes houses and schools. An artist makes things that are beautiful to look at.",
            "People get paid for doing their jobs. The money they earn helps them buy food, pay for a home, and get the things their family needs.",
            "Some people pick a job because they love it. Some pick a job because they are good at it. Many people learn new skills so they can do the job they want.",
          ],
          keyPoints: [
            'There are many different kinds of jobs.',
            'Every job helps other people in some way.',
            'People earn money for the work they do.',
          ],
          activity:
            'Make a "Job Hunt" list. On a walk or a car ride, point out people who are working. Name each job and say how it helps others.',
          check: {
            question: 'What do most jobs have in common?',
            options: ['They help other people', 'They are all done outside', 'They all use a computer'],
            answer: 0,
            explain: 'Jobs can look very different, but every job helps someone.',
          },
          resources: [
            {
              label: 'Money as You Grow (CFPB)',
              href: 'https://www.consumerfinance.gov/consumer-tools/money-as-you-grow/',
            },
          ],
        },
        {
          slug: 'getting-paid-for-chores',
          title: 'Getting paid for chores',
          minutes: 7,
          body: [
            "Leo helps at home every day. He makes his bed and puts his toys away. These are things everyone in the family does to help.",
            "One Saturday, Leo asked if he could do an extra job to earn some money. His dad said, \"You can wash the car with me, and I will pay you two dollars.\" Leo worked hard and got his first pay!",
            "Some families pay kids for extra chores, and some do not. Every family decides what works best for them. Either way, helping out is a great thing to do.",
            "When you earn money, you learn that money takes effort. You may also feel proud of yourself. That good feeling comes from doing a job well.",
          ],
          keyPoints: [
            'Everyone in a family helps out at home.',
            'Some families pay for extra chores beyond the everyday ones.',
            'Earning money teaches us that money takes effort.',
          ],
          activity:
            'Talk with a grown-up about one extra chore you could do this week. Do the chore and draw a star on a chart when it is done.',
          check: {
            question: 'What can earning money for a chore teach you?',
            options: ['Money is always easy to get', 'Money takes effort', 'Chores are never fun'],
            answer: 1,
            explain: 'When you work for money, you learn that it takes effort to earn.',
          },
        },
        {
          slug: 'making-vs-buying-things',
          title: 'Making vs. buying things',
          minutes: 7,
          body: [
            "Ava wanted a birthday card for her grandma. She could buy one at the store, or she could make one at home with paper and crayons.",
            "Ava decided to make it. She drew flowers and wrote a sweet note. Her grandma loved it, and Ava did not have to spend any money.",
            "Sometimes making something is a great choice. It can save money and be a lot of fun. Other times, buying is better, like when you need something you cannot make, such as shoes.",
            "Some people even make things to sell. A lemonade stand is a good example. You make the lemonade, and people pay you for a cup. That is called being creative with work!",
          ],
          keyPoints: [
            'Making something yourself can save money.',
            'Some things are better to buy because we cannot make them.',
            'People can earn money by making things to sell, like lemonade.',
          ],
          activity:
            'Pick one thing you could make instead of buying, like a card, a bookmark, or a snack. Make it with a grown-up and talk about how much money you saved.',
          check: {
            question: 'Which of these is a way to earn money by making something?',
            options: ['Buying a toy', 'Losing a coin', 'Selling lemonade you made'],
            answer: 2,
            explain: 'When you make lemonade and sell it, you earn money from something you created.',
          },
        },
      ],
    },
    {
      slug: 'saving-in-jars',
      title: 'Saving in Jars',
      desc: 'The three-jar system: Spend, Save, and Give. Building the habit of saving from day one.',
      type: 'Hands-On Activity',
      lessons: [
        {
          slug: 'meet-the-three-jars',
          title: 'Meet the three jars',
          minutes: 8,
          body: [
            "Sam got ten dollars for his birthday. He was not sure what to do with it. His aunt gave him three empty jars and said, \"Let me show you a trick.\"",
            "The first jar was labeled Spend. This money is for small things you want soon, like a sticker or a treat. The second jar was labeled Save. This money is for something bigger later.",
            "The third jar was labeled Give. This money is for helping others, like giving to an animal shelter or a food bank. Sam put some money in each jar.",
            "Using three jars helps you plan before you spend. You always have money ready for fun, for later, and for helping. It is a simple habit that lasts a lifetime.",
          ],
          keyPoints: [
            'The Spend jar is for small things you want soon.',
            'The Save jar is for bigger things later.',
            'The Give jar is for helping others.',
          ],
          activity:
            'Find three jars, cups, or boxes. Decorate them and label them Spend, Save, and Give. Next time you get money, split it between the three jars.',
          check: {
            question: 'Which jar is for something bigger you want later?',
            options: ['Spend jar', 'Save jar', 'Give jar'],
            answer: 1,
            explain: 'The Save jar holds money for bigger things you want in the future.',
          },
          resources: [
            {
              label: 'Money as You Grow (CFPB)',
              href: 'https://www.consumerfinance.gov/consumer-tools/money-as-you-grow/',
            },
          ],
        },
        {
          slug: 'setting-a-savings-goal',
          title: 'Setting a savings goal',
          minutes: 7,
          body: [
            "A savings goal is something special you want to save up for. It might be a new ball, a puzzle, or a toy you saw at the store.",
            "First, pick your goal. Then find out how much it costs. Let's say a puzzle costs eight dollars. Now you know how much you need to save.",
            "It helps to draw a picture of your goal and tape it to your Save jar. Every time you see the picture, you will remember why you are saving.",
            "Saving takes patience. You may need to wait a few weeks. But when you finally have enough, you will feel so proud!",
          ],
          keyPoints: [
            'A savings goal is something you save up for.',
            'Find out how much your goal costs.',
            'A picture of your goal helps you remember to save.',
          ],
          activity:
            'Choose one thing you want to save for. Draw it on a piece of paper and write how much it costs. Tape the drawing to your Save jar.',
          check: {
            question: 'What should you find out after you pick a savings goal?',
            options: ['How much it costs', 'What color the box is', 'Who else has one'],
            answer: 0,
            explain: 'Knowing the cost tells you how much money you need to save.',
          },
        },
        {
          slug: 'tracking-your-progress',
          title: 'Tracking your progress',
          minutes: 8,
          body: [
            "Mia was saving for a kite that cost ten dollars. She wanted to know how close she was. So she made a chart with ten boxes, one for each dollar.",
            "Every time Mia added a dollar to her Save jar, she colored in one box. At first, only two boxes were colored. A few weeks later, six boxes were colored!",
            "Watching the boxes fill up made Mia excited to keep saving. She could see that she was getting closer to her goal, one dollar at a time.",
            "Tracking your saving helps you stay on track. It shows you how far you have come and how much is left. And coloring in boxes is fun, too!",
          ],
          keyPoints: [
            'A chart helps you see how much you have saved.',
            'Color in a box each time you add money.',
            'Seeing progress makes you want to keep saving.',
          ],
          activity:
            'Make a savings chart. Draw one box for each dollar your goal costs. Color a box each time you add a dollar to your Save jar.',
          check: {
            question: 'Why is it helpful to track your saving?',
            options: [
              'So you can spend it faster',
              'So you can forget about it',
              'So you can see how close you are to your goal',
            ],
            answer: 2,
            explain: 'A chart shows how far you have come and how much more you need.',
          },
        },
      ],
    },
    {
      slug: 'needs-vs-wants',
      title: 'Needs vs. Wants',
      desc: 'Learning to tell the difference between what we need and what we want.',
      type: 'Story + Activity',
      lessons: [
        {
          slug: 'what-do-we-really-need',
          title: 'What do we really need?',
          minutes: 7,
          body: [
            "A need is something we must have to live and be healthy. Food, water, a home, and clothes to keep us warm are all needs.",
            "A want is something nice to have, but we can live without it. Toys, candy, and video games are wants. They are fun, but they are not needs.",
            "Families take care of needs first. That means money goes to food and a home before it goes to toys. This keeps everyone safe and healthy.",
            "Wants are not bad! It is okay to want things. It just helps to know the difference so we can make good choices with our money.",
          ],
          keyPoints: [
            'Needs are things we must have, like food, water, and a home.',
            'Wants are nice to have, but we can live without them.',
            'Needs come first when we spend money.',
          ],
          activity:
            'Cut out pictures from old magazines or draw them. Sort them into two piles: Needs and Wants. Talk about any pictures that were hard to sort.',
          check: {
            question: 'Which of these is a need?',
            options: ['A new toy car', 'Healthy food', 'A bag of candy'],
            answer: 1,
            explain: 'Healthy food is a need because we must eat to live and grow.',
          },
          resources: [{ label: 'MyMoney.gov', href: 'https://www.mymoney.gov' }],
        },
        {
          slug: 'wants-can-wait',
          title: 'Wants can wait',
          minutes: 6,
          body: [
            "Noah saw a shiny robot at the store. He wanted it right away! But he did not have enough money in his Spend jar.",
            "His mom said, \"Let's wait and think about it.\" Noah felt a little sad. But over the next week, he thought about the robot a lot less.",
            "Sometimes when we wait, we find out we did not really want something that much. Other times, we still want it, and we can save up for it.",
            "Waiting is a superpower. It helps us make sure we spend money on things we truly care about. And it makes getting the thing feel even more special.",
          ],
          keyPoints: [
            'We do not have to buy a want right away.',
            'Waiting helps us decide if we really want something.',
            'If we still want it, we can save up for it.',
          ],
          activity:
            'Make a "Wait List." Write down or draw something you want. Wait one week. Then check: do you still want it as much?',
          check: {
            question: 'What can happen when you wait before buying a want?',
            options: [
              'You might find out you do not want it that much',
              'The price always goes up',
              'Your money disappears',
            ],
            answer: 0,
            explain: 'Waiting gives you time to think about whether you really want it.',
          },
        },
        {
          slug: 'making-smart-choices-at-the-store',
          title: 'Making smart choices at the store',
          minutes: 8,
          body: [
            "Stores are full of colorful things that catch your eye. Some things are placed right by the checkout so you will want to grab them. It is easy to want everything!",
            "Before going to the store, it helps to make a list. A list tells you what you came to buy. It keeps you from buying things you did not plan for.",
            "When you see something new you want, ask yourself: Is this a need or a want? Do I have enough money? Is this the best way to use my money?",
            "You can also compare prices. Two boxes of cereal might look alike, but one may cost less. Picking the one that costs less leaves more money for other things.",
          ],
          keyPoints: [
            'Make a list before you go to the store.',
            'Ask yourself if something is a need or a want.',
            'Compare prices to save money.',
          ],
          activity:
            'Next time you go to the store with a grown-up, help make the shopping list. At the store, find two of the same item and compare which one costs less.',
          check: {
            question: 'What helps you avoid buying things you did not plan for?',
            options: ['Walking faster', 'Shopping when hungry', 'Making a list'],
            answer: 2,
            explain: 'A shopping list reminds you what you came to buy.',
          },
        },
      ],
    },
    {
      slug: 'the-giving-jar',
      title: 'The Giving Jar',
      desc: 'Why sharing and giving is part of good money management, and how generosity makes communities stronger.',
      type: 'Discussion',
      lessons: [
        {
          slug: 'why-we-give',
          title: 'Why we give',
          minutes: 6,
          body: [
            "Lily had a few dollars in her Give jar. She wondered, \"Why should I give my money away?\" Her teacher told her a story about a food bank in their town.",
            "The food bank collects food and money to help families who need it. When people give, more families get the meals they need. Every little bit helps.",
            "Giving makes our neighborhoods and towns stronger. When we help each other, everyone feels cared for. And giving can make you feel happy inside, too.",
            "You do not need a lot of money to give. Even a small amount, put together with what others give, can do a lot of good.",
          ],
          keyPoints: [
            'Giving helps people and places in our community.',
            'Even small gifts add up when many people give.',
            'Giving can make us feel happy, too.',
          ],
          activity:
            'Talk with your family about a time someone helped you. How did it feel? Then talk about one way your family could help someone else.',
          check: {
            question: 'Do you need a lot of money to give?',
            options: [
              'Yes, only rich people can give',
              'No, small gifts add up and help',
              'Yes, you need at least one hundred dollars',
            ],
            answer: 1,
            explain: 'Small gifts from many people add up to make a big difference.',
          },
          resources: [
            {
              label: 'Money as You Grow (CFPB)',
              href: 'https://www.consumerfinance.gov/consumer-tools/money-as-you-grow/',
            },
          ],
        },
        {
          slug: 'choosing-a-cause-you-care-about',
          title: 'Choosing a cause you care about',
          minutes: 7,
          body: [
            "A cause is something you care about and want to help. Some people care about animals. Some care about parks, books, or kids who need school supplies.",
            "Ben loves dogs. He decided to give the money in his Give jar to an animal shelter. The shelter uses the money to buy food and toys for dogs waiting for new homes.",
            "To choose your cause, think about what makes you happy or what makes you want to help. Is it animals? Nature? People in your town?",
            "Ask a grown-up to help you find a safe, trusted place to give. When you give to something you love, it feels extra special.",
          ],
          keyPoints: [
            'A cause is something you care about and want to help.',
            'Think about what you love to choose your cause.',
            'Ask a grown-up to help you find a trusted place to give.',
          ],
          activity:
            'Draw three things you care about, like animals, nature, or friends. Circle the one you want to help most. With a grown-up, find a local group that helps with it.',
          check: {
            question: 'What is a cause?',
            options: [
              'Something you care about and want to help',
              'A kind of coin',
              'A store that sells toys',
            ],
            answer: 0,
            explain: 'A cause is something you care about, like animals or nature, that you want to help.',
          },
        },
        {
          slug: 'giving-your-time-not-just-money',
          title: 'Giving your time, not just money',
          minutes: 7,
          body: [
            "Giving is not only about money. You can also give your time and your help. This is called volunteering.",
            "Zoe and her dad picked up trash at the park one Saturday. They did not spend a single penny. But the park looked clean and beautiful when they were done.",
            "There are many ways to give your time. You can help a neighbor carry groceries, read to a younger child, or make cards for people in a nursing home.",
            "Giving your time is a gift anyone can share. Kindness and helping hands make the world a better place, one small act at a time.",
          ],
          keyPoints: [
            'You can give your time, not just your money.',
            'Giving your time to help is called volunteering.',
            'Small acts of kindness make a big difference.',
          ],
          activity:
            'Plan one "helping day" with your family. Pick something to do, like cleaning up a park or making cards for neighbors. Talk about how it felt afterward.',
          check: {
            question: 'What is it called when you give your time to help others?',
            options: ['Shopping', 'Saving', 'Volunteering'],
            answer: 2,
            explain: 'Volunteering means giving your time and help without getting paid.',
          },
        },
      ],
    },
    {
      slug: 'my-first-goal',
      title: 'My First Goal',
      desc: 'Setting a real savings goal and making a simple plan to reach it, with a celebration at the end.',
      type: 'Project',
      lessons: [
        {
          slug: 'choosing-your-goal',
          title: 'Choosing your goal',
          minutes: 8,
          body: [
            "Now it is time for a real project: your very first savings goal! A good goal is something you really want and can save for in a few weeks or months.",
            "Think about what you would love to have. It could be a book, art supplies, a ball, or a game. Pick one thing, not five. One goal is easier to reach.",
            "Make sure your goal is not too big. If something costs a lot, it might take a very long time to save. Starting with a smaller goal helps you win and feel proud.",
            "Once you choose, tell someone about your goal. Saying it out loud helps you remember it and gives you a helper to cheer you on.",
          ],
          keyPoints: [
            'Pick one thing you really want.',
            'Choose a goal that is not too big for your first try.',
            'Tell someone about your goal so they can cheer you on.',
          ],
          activity:
            'Write or draw your goal on a big piece of paper. Add the price with a grown-up. Hang it somewhere you will see it every day.',
          check: {
            question: 'What makes a good first savings goal?',
            options: [
              'Something very expensive',
              'Something you want that you can save for soon',
              'Five different things at once',
            ],
            answer: 1,
            explain: 'A first goal should be something you want and can reach in a few weeks or months.',
          },
          resources: [{ label: 'MyMoney.gov', href: 'https://www.mymoney.gov' }],
        },
        {
          slug: 'making-a-saving-plan',
          title: 'Making a saving plan',
          minutes: 9,
          body: [
            "A plan tells you how you will reach your goal. Let's say your goal costs ten dollars. You need to figure out how you will get those ten dollars.",
            "Think about where your money will come from. Maybe you get birthday money, or you earn a little for extra chores. Write down each way you can add money.",
            "Next, decide how much to save each week. If you save two dollars every week, you will reach ten dollars in five weeks. That is your plan!",
            "Plans can change, and that is okay. If you have a slow week, just keep going. Every coin you add brings you closer to your goal.",
          ],
          keyPoints: [
            'A plan shows how you will reach your goal.',
            'Decide how much to save each week.',
            'Keep going, even if one week is slow.',
          ],
          activity:
            'Fill in this plan with a grown-up: My goal costs ___ dollars. I will save ___ dollars each week. I will reach my goal in ___ weeks.',
          check: {
            question: 'If you save 2 dollars each week, how many weeks to save 10 dollars?',
            options: ['5 weeks', '2 weeks', '10 weeks'],
            answer: 0,
            explain: '2 dollars each week for 5 weeks adds up to 10 dollars.',
          },
        },
        {
          slug: 'celebrating-milestones',
          title: 'Celebrating milestones',
          minutes: 7,
          body: [
            "A milestone is a step along the way to your goal. If your goal is ten dollars, reaching five dollars is a milestone. You are halfway there!",
            "It is fun to celebrate milestones. You could do a happy dance, put a sticker on your chart, or tell your family the good news. Celebrations do not need to cost money.",
            "When you finally reach your goal, celebrate big! You worked hard and waited patiently. Now you can buy the thing you saved for and enjoy it.",
            "After you reach one goal, you can pick a new one. Each goal you reach makes you a stronger saver. You are growing into a real money sprout!",
          ],
          keyPoints: [
            'A milestone is a step along the way to your goal.',
            'Celebrate milestones in fun ways that do not cost money.',
            'After reaching a goal, you can set a new one.',
          ],
          activity:
            'Mark the halfway point on your savings chart with a star. When you reach it, have a small celebration, like a family dance party or a special story time.',
          check: {
            question: 'What is a milestone?',
            options: [
              'A big rock by the road',
              'Spending all your money',
              'A step along the way to your goal',
            ],
            answer: 2,
            explain: 'A milestone is a step on the way to your goal, like reaching the halfway point.',
          },
        },
      ],
    },
  ],
};
