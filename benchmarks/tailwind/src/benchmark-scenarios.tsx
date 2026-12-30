import { render } from '@react-email/render';
import { Body, Head, Html, Tailwind, Text } from 'react-email';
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

async function time(run: () => Promise<unknown>) {
  const start = performance.now();
  await run();
  return performance.now() - start;
}

async function medianTime(iterations: number, run: () => Promise<unknown>) {
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    times.push(await time(run));
  }
  return times.sort((a, b) => a - b)[Math.floor(iterations / 2)]!;
}

const report = (name: string, milliseconds: number) =>
  console.log(`${name.padEnd(40)} ${milliseconds.toFixed(2)}ms`);

const renderEmail = () => render(<EmailWithTailwind Tailwind={Tailwind} />);

async function main() {
  report('first render', await time(renderEmail));
  await medianTime(100, renderEmail);
  report('same email again', await medianTime(200, renderEmail));
  report(
    'same email, 50 at once, each',
    (await medianTime(10, () =>
      Promise.all(Array.from({ length: 50 }, renderEmail)),
    )) / 50,
  );
  for (const seed of Array.from({ length: 20 }, (_, i) => i)) {
    const elapsed = await time(() => render(<GeneratedEmail seed={seed} />));
    if (seed % 5 === 0 || seed === 19) {
      report(`different email #${seed + 1}`, elapsed);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
