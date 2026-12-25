import type { ReactNode } from 'react';

export const REPOSITORY = 'https://github.com/delmior/zsign-web';
const ZSIGN = 'https://github.com/zhlynn/zsign';

const questions: { question: string; answer: ReactNode }[] = [
  {
    question: 'Is my certificate uploaded to a server?',
    answer:
      'No. There is no server that could receive it. The page reads your files on your device, signs the app there and gives you the result as a download.',
  },
  {
    question: 'Can I sign an IPA without a Mac?',
    answer:
      'Yes. Signing happens in the browser, so Windows and Linux work too. You need a .p12 certificate and a provisioning profile that were made earlier.',
  },
  {
    question: 'Does it work offline?',
    answer:
      'Yes. After the first visit the site is saved in your browser, about 3 MB. It then opens and signs apps without the internet. The browser may delete the saved copy if you do not visit for a long time.',
  },
  {
    question: 'Does it give me a certificate?',
    answer:
      'No. Use your own from the Apple Developer Program or from your company. Be careful with free certificates from the internet: Apple often revokes them, and apps signed with them stop opening.',
  },
  {
    question: 'How do I install the signed IPA on my iPhone?',
    answer:
      'This page only signs. To install, connect the iPhone to a computer and use Apple Configurator or Xcode on a Mac, or ideviceinstaller on Windows and Linux. The iPhone must be listed in the provisioning profile, unless it is an enterprise profile.',
  },
  {
    question: 'Why does the signed app fail to install?',
    answer:
      'Most often the profile does not list the device, the profile or certificate has expired, the certificate was revoked, or the bundle ID does not match the one in the profile.',
  },
  {
    question: 'Can I re-sign an app from the App Store?',
    answer:
      'No. Apps downloaded from the App Store are encrypted, and a new signature does not remove the encryption. Sign only apps that you made or are allowed to change.',
  },
  {
    question: 'What does ad-hoc signing without a certificate do?',
    answer:
      'It adds a signature that belongs to nobody. A normal iPhone does not accept it. It is meant for jailbroken devices and for tools that sign the app again later.',
  },
];

/** The text below the form. It is part of the built HTML, so it can be read without running any code. */
export function Guide() {
  return (
    <div className="mt-14 grid gap-10 leading-relaxed">
      <Section title="How to sign an IPA file">
        <ol className="grid list-decimal gap-2 pl-6">
          <li>Choose the app, an .ipa file.</li>
          <li>Choose your certificate, a .p12 file, and enter its password.</li>
          <li>
            Choose the provisioning profile, a .mobileprovision file. Add one more for each app extension if needed.
          </li>
          <li>To change the bundle ID or the name, or to add a dylib, open “Change the app”.</li>
          <li>Press “Sign” and download the signed IPA.</li>
        </ol>
      </Section>

      <Section title="What you need">
        <ul className="grid list-disc gap-2 pl-6">
          <li>
            <strong>A certificate with its private key (.p12).</strong> On a Mac, export it from Keychain Access.
          </li>
          <li>
            <strong>A provisioning profile (.mobileprovision)</strong> made for the same certificate. Download it from
            your Apple Developer account.
          </li>
          <li>
            <strong>A recent browser:</strong> Safari 16.4, Chrome 111, Firefox 128 or newer.
          </li>
        </ul>
      </Section>

      <Section title="Why sign in the browser">
        <p>
          Anyone who has your .p12 file and its password can sign apps in your name. Many online signing services ask
          you to upload both. Here they stay on your device: zsign is compiled to WebAssembly and runs inside the page.
        </p>
        <p>
          You can check this yourself. Wait until “Ready to work offline” appears at the top, turn off the internet and
          sign an app. It still works, because nothing has to be sent.
        </p>
      </Section>

      <Section title="What it can do">
        <ul className="grid list-disc gap-2 pl-6">
          <li>Sign an app together with its frameworks and extensions.</li>
          <li>Change the bundle ID, name, version and minimum iOS version.</li>
          <li>Inject and remove dylibs.</li>
          <li>Remove app extensions and the watch app.</li>
        </ul>
        <p>
          All of this comes from zsign. “Other zsign options” takes the same{' '}
          <Link href={`${ZSIGN}#readme`}>command line options</Link>.
        </p>
      </Section>

      <Section title="Limits">
        <ul className="grid list-disc gap-2 pl-6">
          <li>
            The unpacked app has to fit in memory. A 620 MB IPA took about 20 seconds in Chrome on a Mac. Apps of
            several gigabytes may fail, and phones have less memory than computers.
          </li>
          <li>It does not check whether Apple has revoked the certificate.</li>
          <li>It does not install apps on a device.</li>
        </ul>
      </Section>

      <Section title="Questions and answers">
        {questions.map(({ question, answer }) => (
          <div key={question}>
            <h3 className="font-semibold">{question}</h3>
            <p>{answer}</p>
          </div>
        ))}
      </Section>

      <footer className="border-t border-zinc-200 pt-6 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
        <p>
          zsign web is an unofficial web version of <Link href={ZSIGN}>zsign</Link> by zhlynn. It is not affiliated with
          Apple. <Link href={REPOSITORY}>Source code on GitHub</Link>.
        </p>
      </footer>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="text-blue-700 underline underline-offset-2 dark:text-blue-400">
      {children}
    </a>
  );
}
