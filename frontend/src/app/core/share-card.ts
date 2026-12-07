import { I18n } from './i18n/i18n.service';
import { Ui } from './ui.service';

/** Stands in for a photo that can't be downloaded, so one bad photo doesn't cost the whole picture. */
const BLANK_PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/**
 * Shares a card on screen as a picture (WhatsApp, email…), with a caption.
 * Browsers that can't share files get the picture downloaded to attach by hand.
 */
export const shareCard = async (el: HTMLElement | null, filename: string, text: string, ui: Ui, i18n: I18n) => {
  let file: File | undefined;
  let reason = '';
  if (el) {
    // Opened parts (like a team's accordion) close first, so the picture shows everyone.
    if (el.querySelector('.tacc-col.open')) {
      document.dispatchEvent(new Event('card-capture'));
      await new Promise(r => setTimeout(r, 500));
    }
    try {
      const { toBlob } = await import('html-to-image');
      const blob = await toBlob(el, { pixelRatio: 3, cacheBust: true, imagePlaceholder: BLANK_PHOTO });
      if (blob) file = new File([blob], filename, { type: 'image/png' });
    } catch (err) {
      console.error('Card picture failed:', err);
      reason = (err as Error)?.name || String((err as Event)?.type || '');
    }
    if (!file) ui.toast(`${i18n.t('card.noPicture')}${reason ? ` (${reason})` : ''}`, 'error', 7000);
  }
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (file && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ text, files: [file] });
      return;
    } catch (err) {
      const name = (err as DOMException)?.name;
      if (name === 'AbortError') return;
      // iPhone refuses to share if making the picture took too long after the tap: ask for one more tap.
      if (name === 'NotAllowedError') {
        const again = await ui.confirm({ title: i18n.t('card.ready'), confirm: i18n.t('app.share') });
        if (again) await nav.share({ text, files: [file] }).catch(() => {});
        return;
      }
      ui.toast(`${i18n.t('card.noShare')} (${name})`, 'error', 7000);
    }
  }
  if (file) {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  await ui.share(text);
};
