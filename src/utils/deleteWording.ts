// Wording for the delete confirmations. Kept out of the dialogs because six of
// them say the same thing, and because "permanently" is a promise the app can
// only keep when the trash is off or explicitly bypassed.

export interface DeleteWordingInput {
  isEn: boolean;
  trashEnabled: boolean;
  /** The dialog's "delete permanently" checkbox — skips the trash write. */
  permanent: boolean;
  /** 1 renders the singular "datapoint" subject, anything else the plural. */
  count: number;
}

export function deleteDescription({ isEn, trashEnabled, permanent, count }: DeleteWordingInput): string {
  const single = count === 1;
  const irreversible = permanent || !trashEnabled;
  if (irreversible) {
    if (isEn) {
      return single
        ? 'The following datapoint will be deleted permanently:'
        : 'The following objects will be deleted permanently:';
    }
    return single
      ? 'Folgender Datenpunkt wird unwiderruflich gelöscht:'
      : 'Folgende Objekte werden unwiderruflich gelöscht:';
  }
  if (isEn) {
    return single
      ? 'The following datapoint moves to the trash and can be restored from there:'
      : 'The following objects move to the trash and can be restored from there:';
  }
  return single
    ? 'Folgender Datenpunkt wandert in den Papierkorb und kann von dort wiederhergestellt werden:'
    : 'Folgende Objekte wandern in den Papierkorb und können von dort wiederhergestellt werden:';
}
