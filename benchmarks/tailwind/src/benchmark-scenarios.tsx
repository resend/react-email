import { render } from '@react-email/render';
import { Body, Head, Html, Tailwind, Text } from 'react-email';
import { Bench } from 'tinybench';
import EmailWithTailwind from './emails/with-tailwind.js';

const colors = ['red', 'blue', 'green', 'slate', 'amber'];
const shades = [100, 300, 500, 700, 900];

function GeneratedEmail({ seed }: { seed: number }) {
  return (
    <Tailwind>
      <Html>
        <Head />
        <Body className="bg-white font-sans">
          {Array.from({ length: 40 }, (_, i) => {
            const n = seed * 40 + i;
            const color = `${colors[n % 5]}-${shades[(n >> 2) % 5]}`;
            return (
              <div
                className={`space-y-${n % 11} rounded-lg bg-${color} hover:bg-${color}`}
                key={i}
              >
                <Text
                  className={`p-${n % 13} m-[${n}px] text-${color} shadow-md sm:p-${n % 7}`}
                >
                  Row {i}
                </Text>
              </div>
            );
          })}
        </Body>
      </Html>
    </Tailwind>
  );
}

async function main() {
  const bench = new Bench({ time: 100 });
  let seed = 0;

  bench
    .add('same email', async () => {
      await render(<EmailWithTailwind Tailwind={Tailwind} />);
    })
    .add('same email, 50 at once', async () => {
      await Promise.all(
        Array.from({ length: 50 }, () =>
          render(<EmailWithTailwind Tailwind={Tailwind} />),
        ),
      );
    })
    .add('different email every time', async () => {
      await render(<GeneratedEmail seed={seed++} />);
    });

  await bench.run();

  return bench;
}

main()
  .then((bench) => {
    console.table(bench.table());
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
