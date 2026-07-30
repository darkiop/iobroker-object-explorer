import { describe, it, expect } from 'vitest'
import { deleteDescription } from './deleteWording'

describe('deleteDescription', () => {
  it('promises the trash when it is on and the delete is not permanent', () => {
    expect(deleteDescription({ isEn: true, trashEnabled: true, permanent: false, count: 1 }))
      .toBe('The following datapoint moves to the trash and can be restored from there:')
    expect(deleteDescription({ isEn: false, trashEnabled: true, permanent: false, count: 1 }))
      .toBe('Folgender Datenpunkt wandert in den Papierkorb und kann von dort wiederhergestellt werden:')
  })

  it('warns about a permanent delete when the checkbox is set', () => {
    expect(deleteDescription({ isEn: true, trashEnabled: true, permanent: true, count: 1 }))
      .toBe('The following datapoint will be deleted permanently:')
  })

  // Without the trash there is nothing to opt out of, so the old wording is the
  // truthful one whatever the checkbox says.
  it('warns about a permanent delete when the trash is off', () => {
    expect(deleteDescription({ isEn: true, trashEnabled: false, permanent: false, count: 1 }))
      .toBe('The following datapoint will be deleted permanently:')
    expect(deleteDescription({ isEn: false, trashEnabled: false, permanent: false, count: 1 }))
      .toBe('Folgender Datenpunkt wird unwiderruflich gelöscht:')
  })

  it('uses the plural subject for more than one object', () => {
    expect(deleteDescription({ isEn: true, trashEnabled: true, permanent: false, count: 3 }))
      .toBe('The following objects move to the trash and can be restored from there:')
    expect(deleteDescription({ isEn: false, trashEnabled: false, permanent: false, count: 3 }))
      .toBe('Folgende Objekte werden unwiderruflich gelöscht:')
  })

  // A group dialog can legitimately render with an empty selection.
  it('treats a count of 0 as plural', () => {
    expect(deleteDescription({ isEn: true, trashEnabled: true, permanent: true, count: 0 }))
      .toBe('The following objects will be deleted permanently:')
  })
})
