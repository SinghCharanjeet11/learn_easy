import Image from "next/image";
import Link from "next/link";

import { HeroTrace } from "./hero-trace";
import { LandingAction } from "./landing-action";
import { RevealRoot } from "./reveal-root";
import { StackPlayground } from "./stack-playground";
import { Logo } from "@/components/brand/logo";

const STAGES = [
  { grow: 1, measure: "One upload", clause: "First, bring your lecture, slides, PDF or code." },
  { grow: 2.2, measure: "Every answer cited", clause: "Then ask the tutor; each claim links to the passage it came from." },
  { grow: 2.6, measure: "Every step on the record", clause: "Next, run the idea in a lab and predict each step before it happens." },
  { grow: 1.6, measure: "Two kinds of proof", clause: "Finally, a concept counts as learned after two different kinds of evidence pass." },
];

const FEATURES = [
  {
    title: "A tutor that shows its sources",
    body: "Answers come only from what you uploaded. Every claim carries a citation to the exact passage, page or timestamp, and when your material cannot support an answer, the tutor says so.",
    image: {
      src: "/landing/tutor.jpg",
      width: 741,
      height: 538,
      alt: "The tutor answering a question about linked lists, with a cited timestamp from the lecture.",
    },
    size: "wide",
  },
  {
    title: "Notes that stay yours",
    body: "Raw notes are kept as history. AI polishing arrives as a separate version you accept or reject, and code, formulas and names are protected from rewording.",
    image: { src: "/landing/notes.jpg", width: 744, height: 1284, alt: "A note about pointers with an AI suggestion waiting to be accepted." },
    size: "tall",
  },
  {
    title: "Labs that never run your code",
    body: "Linked lists, stacks and queues play out as deterministic traces you can step through, rewind and predict. The server judges each prediction against the real run.",
    image: {
      src: "/landing/lab-predict.jpg",
      width: 1016,
      height: 1178,
      alt: "The Linked List lab in prediction mode, after a correct prediction judged by the server.",
    },
    size: "square",
  },
  {
    title: "A brain you can turn in your hands",
    body: "Explore a simplified 3D map by mouse, keyboard or touch. Switch on hand gestures if you like; the camera is processed in your browser and never uploaded.",
    image: { src: "/landing/brain.jpg", width: 642, height: 683, alt: "The 3D brain showcase with its regions in different colours." },
    size: "wide",
  },
  {
    title: "Progress you have to earn",
    body: "Time on a page counts for nothing. Quizzes, predictions, teach-backs and practice interviews do, and the next step points at the smallest thing worth revisiting.",
    image: { src: "/landing/learning.jpg", width: 1015, height: 657, alt: "My Learning, listing concepts with the evidence recorded for each." },
    size: "square",
  },
];

/** Optional generated media under public/landing/; each slot renders only when its file was present at build. */
export type LandingMedia = { film: boolean; heroArt: boolean };

export function Landing({ media = { film: false, heroArt: false } }: { media?: LandingMedia }) {
  return (
    <div className="lp">
      <RevealRoot />
      <header className="lp-nav">
        <Link href="/" className="lp-wordmark" aria-label="LearnEasy home">
          <Logo size={34} />
        </Link>
        <nav aria-label="Landing">
          <a href="#try">Try it</a>
          <a href="#how">How it works</a>
          <a href="#inside">Inside the studio</a>
          <Link href="/login">Sign in</Link>
        </nav>
      </header>

      <main>
        <section className="lp-hero" aria-labelledby="lp-title">
          <h1 id="lp-title" className="lp-sentence">
            <span>Learn</span>
            <HeroTrace />
            <span className="lp-visually-hidden">it</span>
            <span>by doing.</span>
          </h1>
          <figure className="lp-hero-figure">
            <Image
              src="/landing/lab.jpg"
              width={1016}
              height={965}
              alt="The Stack lab part-way through a run: the editor, the stack with B on top, and the step-by-step timeline."
              priority
              sizes="(max-width: 1000px) 100vw, 46vw"
            />
            <figcaption>The Stack lab, part-way through a run.</figcaption>
          </figure>
          <div className="lp-hero-foot">
            <p>
              LearnEasy is a learning studio. Ask a tutor about your own lectures and notes, then prove you understand by running the idea step by step and
              predicting what happens next.
            </p>
            <LandingAction />
          </div>
        </section>

        <section id="try" className="lp-section lp-try" aria-labelledby="lp-try-title">
          <h2 id="lp-try-title" data-reveal>
            Type a program. Watch it run.
          </h2>
          <div data-reveal>
            <StackPlayground />
          </div>
          <p className="lp-note" data-reveal>
            This preview runs in your browser. In the lab, the server runs every program and judges each prediction you make.
          </p>
        </section>

        <section id="how" className="lp-section lp-how" aria-labelledby="lp-how-title">
          <h2 id="lp-how-title" data-reveal>
            From your notes to proof
          </h2>
          <ol className="lp-bar" data-ui>
            {STAGES.map((stage) => (
              <li key={stage.measure} style={{ flexGrow: stage.grow }} data-reveal>
                <span className="lp-bar-fill">{stage.measure}</span>
                <span className="lp-bar-clause">{stage.clause}</span>
              </li>
            ))}
          </ol>
        </section>

        {media.film && (
          <section className="lp-film" aria-label="The studio in motion">
            <video
              className="lp-film-video"
              src="/landing/film.mp4"
              poster={media.heroArt ? "/landing/film-poster.jpg" : undefined}
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
            />
            <p className="lp-film-caption">One lecture becomes a lab: nodes link, a pointer moves, a prediction is judged.</p>
          </section>
        )}

        <section id="inside" className="lp-section lp-inside" aria-labelledby="lp-inside-title">
          <h2 id="lp-inside-title" data-reveal>
            Inside the studio
          </h2>
          <div className="lp-rows">
            {FEATURES.map((feature) => (
              <article key={feature.title} className="lp-row">
                <div className="lp-row-text" data-reveal>
                  <h3>{feature.title}</h3>
                  <p>{feature.body}</p>
                </div>
                <figure className={`lp-row-figure is-${feature.size}`} data-reveal="">
                  <Image
                    src={feature.image.src}
                    width={feature.image.width}
                    height={feature.image.height}
                    alt={feature.image.alt}
                    sizes="(max-width: 760px) 100vw, 40vw"
                  />
                </figure>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-close" aria-labelledby="lp-close-title">
          <h2 id="lp-close-title" data-reveal>
            Learn it. Then prove it.
          </h2>
          <div className="lp-close-foot" data-reveal>
            <p>Bring one lecture and one question. The studio takes it from there.</p>
            <LandingAction className="lp-button lp-button-inverse" />
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-footer-top">
          <p className="lp-footer-invite">Your next lecture is a lab waiting to happen.</p>
          <ul>
            <li>
              <Link href="/register">Create an account</Link>
            </li>
            <li>
              <Link href="/login">Sign in</Link>
            </li>
            <li>
              <a href="https://github.com/SinghCharanjeet11/learn_easy">Source on GitHub</a>
            </li>
          </ul>
        </div>
        <div className="lp-footer-legal">
          <span>© 2026 LearnEasy</span>
          <span>Screens shown are the working app.</span>
        </div>
        <p className="lp-footer-name" aria-hidden="true">
          learneasy
        </p>
      </footer>
    </div>
  );
}
