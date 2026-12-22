import { useQueryClient } from '@tanstack/react-query';
import type { MouseEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { fetchCurrentUser, signIn } from '../api/auth';
import { ME } from '../app/queryClient';
import { startOver } from './storage';

const REPOSITORY = 'https://github.com/Il-Sic/agenda-ambulatorio';

const VIEW =
  'inline-flex min-h-9 items-center rounded-lg px-2.5 underline-offset-[6px] hover:underline aria-[current=page]:bg-white aria-[current=page]:font-bold aria-[current=page]:text-ink aria-[current=page]:no-underline';
const PLAIN = 'inline-flex min-h-9 items-center underline underline-offset-4';

/** The whole app under a bar that says what this is. The screen of the waiting room stays bare. */
export function DemoFrame() {
  const { pathname } = useLocation();
  return (
    <>
      {pathname !== '/sala' && <DemoBar />}
      <Outlet />
    </>
  );
}

/** Three people use the clinic's site: the demo lets one visitor be each of them in turn. */
function DemoBar() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  /** Nobody should have to type a password to look around: the front desk opens signed in. */
  async function openFrontDesk(event: MouseEvent) {
    event.preventDefault();
    await fetchCurrentUser().catch(() => signIn('segreteria', 'segreteria-demo'));
    await queryClient.invalidateQueries({ queryKey: ME });
    await navigate('/segreteria');
  }

  async function beginAgain() {
    startOver();
    queryClient.clear();
    await navigate('/');
  }

  return (
    <aside aria-label="Informazioni sulla demo" className="on-ink bg-[#0b1724] text-sm text-white">
      <div className="mx-auto flex max-w-[88rem] flex-wrap items-center gap-x-6 px-4 py-1 sm:px-6">
        <p>
          <strong>Demo</strong>, server simulato
          <span className="max-sm:hidden"> nel tuo browser</span>
        </p>
        {/* On a phone the three views take a row of their own, under the rest. */}
        <nav aria-label="Punti di vista" className="-mx-2.5 flex max-sm:order-last max-sm:w-full">
          <NavLink to="/" end className={VIEW}>
            Paziente
          </NavLink>
          <NavLink
            to="/segreteria"
            className={VIEW}
            onClick={(event) => {
              void openFrontDesk(event);
            }}
          >
            Segreteria
          </NavLink>
          <Link to="/sala" target="_blank" rel="noopener" className={VIEW}>
            Sala d’attesa
            <span className="sr-only"> (si apre in una nuova scheda)</span>
          </Link>
        </nav>
        <div className="ml-auto flex gap-x-5">
          <a href={REPOSITORY} className={PLAIN}>
            Codice<span className="max-sm:sr-only">&nbsp;su GitHub</span>
          </a>
          <button type="button" className={PLAIN} onClick={() => void beginAgain()}>
            Ricomincia
          </button>
        </div>
      </div>
    </aside>
  );
}
