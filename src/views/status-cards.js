// Hinweise, bevor jemand die Aufträge sehen kann: nicht angemeldet, E-Mail nicht bestätigt,
// neuen Nutzungsbedingungen noch nicht zugestimmt, noch nicht von der Teamleitung freigeschaltet.
import { pb, refreshAuth } from '../api.js';
import { HAS_SERVER } from '../config.js';
import { LEGAL_VERSION } from '../legal/operator.js';
import { esc, toast, errorMessage, withBusy } from '../util.js';
import { refresh } from '../router.js';

/** HTML der passenden Hinweis-Karte – oder '' wenn alles in Ordnung ist. */
export function accountCardHtml(user) {
  if (!HAS_SERVER) {
    return `
      <section class="card account-card">
        <h2>Kein Server eingestellt</h2>
        <p class="muted">Für die Aufträge braucht die App den SemihStudio-Server (<code>VITE_API_URL</code>).</p>
      </section>`;
  }

  if (!user) {
    return `
      <section class="card account-card hero">
        <h2>Willkommen bei SemihStudio 👋</h2>
        <p>Hier verwaltet dein Team seine Aufträge – auf dem Handy, am PC und im Browser, auch ohne Internet.</p>
        <p class="muted small">Ein Konto bekommst du nur mit Einladung.</p>
        <div class="actions">
          <a class="btn primary" href="#/login">Anmelden</a>
          <a class="btn" href="#/registrieren">Mit Einladung registrieren</a>
        </div>
      </section>`;
  }

  if (!user.verified) {
    return `
      <section class="card account-card notice-card">
        <h2>Bitte bestätige deine E-Mail-Adresse</h2>
        <p>Wir haben dir eine E-Mail an <strong>${esc(user.email)}</strong> geschickt. Klicke auf den Link darin,
           um deine Adresse zu bestätigen. Danach schaltet dich die Teamleitung frei, und du siehst die Aufträge
           deines Teams.</p>
        <div class="actions">
          <button type="button" class="btn primary" data-action="check">Ich habe bestätigt</button>
          <button type="button" class="btn" data-action="resend">E-Mail erneut senden</button>
        </div>
        <p class="muted small">Keine E-Mail bekommen? Schau auch im Spam-Ordner nach.</p>
      </section>`;
  }

  if (user.terms_version !== LEGAL_VERSION) {
    return `
      <section class="card account-card notice-card">
        <h2>Neue Nutzungsbedingungen</h2>
        <p>Wir haben unsere <a href="#/nutzungsbedingungen" data-legal="nutzungsbedingungen">Nutzungsbedingungen</a>
           und die <a href="#/datenschutz" data-legal="datenschutz">Datenschutzerklärung</a> aktualisiert
           (neu: Teamleitung, die neue Konten freischaltet). Bitte lies sie dir durch und stimme zu, um weiterzumachen.</p>
        <div class="actions">
          <button type="button" class="btn primary" data-action="accept-terms">Zustimmen</button>
          <a class="btn" href="#/konto">Zum Konto</a>
        </div>
      </section>`;
  }

  if (user.approved === false) {
    return `
      <section class="card account-card notice-card">
        <h2>Warte auf die Freischaltung</h2>
        <p>Deine E-Mail-Adresse ist bestätigt ✅. Jetzt muss dich noch die <strong>Teamleitung</strong> freischalten –
           sie hat dazu eine E-Mail bekommen. Sobald es so weit ist, bekommst du auch eine E-Mail und siehst hier
           die Aufträge deines Teams.</p>
        <div class="actions">
          <button type="button" class="btn primary" data-action="check-approval">Nochmal prüfen</button>
          <a class="btn" href="#/konto">Zum Konto</a>
        </div>
        <p class="muted small">Dauert es zu lange? Sag der Person Bescheid, die dich eingeladen hat.</p>
      </section>`;
  }

  return '';
}

export function bindAccountCard(outlet, user) {
  const card = outlet.querySelector('.account-card');
  if (!card || !user) return;

  card.querySelector('[data-action="check"]')?.addEventListener('click', async (event) => {
    await withBusy(event.currentTarget, 'Prüfe…', async () => {
      const fresh = await refreshAuth();
      if (fresh?.verified) {
        toast(
          fresh.approved === false
            ? 'E-Mail bestätigt! Jetzt muss dich noch die Teamleitung freischalten.'
            : 'E-Mail bestätigt – willkommen im Team!',
          'success',
        );
        refresh();
      } else {
        toast('Noch nicht bestätigt. Klicke auf den Link in der E-Mail.', 'info');
      }
    });
  });

  card.querySelector('[data-action="check-approval"]')?.addEventListener('click', async (event) => {
    await withBusy(event.currentTarget, 'Prüfe…', async () => {
      const fresh = await refreshAuth();
      if (fresh && fresh.approved !== false) {
        toast('Du bist freigeschaltet – willkommen im Team!', 'success');
        refresh();
      } else {
        toast('Noch nicht freigeschaltet. Du bekommst eine E-Mail, sobald es so weit ist.', 'info');
      }
    });
  });

  card.querySelector('[data-action="resend"]')?.addEventListener('click', async (event) => {
    await withBusy(event.currentTarget, 'Sende…', async () => {
      try {
        await pb.collection('users').requestVerification(user.email);
        toast('E-Mail wurde erneut gesendet.', 'success');
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    });
  });

  card.querySelector('[data-action="accept-terms"]')?.addEventListener('click', async (event) => {
    await withBusy(event.currentTarget, 'Speichere…', async () => {
      try {
        const saved = await pb.collection('users').update(user.id, { terms_version: LEGAL_VERSION });
        if (saved.terms_version !== LEGAL_VERSION) {
          // Der Server kennt die neue Version noch nicht (Pi noch nicht aktualisiert)
          toast('Das klappt erst nach dem nächsten Server-Update.', 'info');
          return;
        }
        toast('Danke! Deine Zustimmung wurde gespeichert.', 'success');
        refresh();
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    });
  });
}
