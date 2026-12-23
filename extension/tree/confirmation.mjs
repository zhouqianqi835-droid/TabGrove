// The worker determines membership. Keep its exact confirmation token for the second request.
export function createActionHandler({ $, send, notice, getState, getOptions, refresh }) {
  return async function act(op, node = {}, confirmed) {
    try {
      if (getOptions().enabled[op] === false) return
      const response = await send(op, {
        id: node.id,
        tab: node.tab,
        confirmed,
        ...(op === 'track' ? { win: getState().browser } : {})
      })
      if (response?.confirm) {
        const affected = response.confirm,
          closing = op === 'close',
          dialog = $('confirm')
        if (response.members) {
          const count = affected + ' tab' + (affected === 1 ? '' : 's')
          const closingTree = op === 'closeTree'
          dialog.querySelector('h2').textContent = closingTree
            ? 'Close ' + count + '?'
            : 'Stop tracking ' + count + '?'
          dialog.querySelector('p').textContent =
            (confirmed ? 'The branch changed. Review the new selection. ' : '') +
            '“' +
            (node.label || node.title).slice(0, 110) +
            '” and all its descendants, including folded tabs, ' +
            (closingTree
              ? 'will close. Unsaved work may be lost.'
              : 'will leave the tree. All tabs will stay open.')
          $('accept').textContent = closingTree ? 'Close ' + count : 'Stop tracking'
          $('accept').onclick = () => {
            dialog.close()
            act(op, node, response.members)
          }
          $('cancel').onclick = () => dialog.close()
          dialog.showModal()
          return
        }
        dialog.querySelector('h2').textContent = closing
          ? 'Close this parent tab?'
          : 'Stop tracking this parent?'
        dialog.querySelector('p').textContent =
          affected +
          ' direct child tab' +
          (affected === 1 ? '' : 's') +
          ' will become orphaned. Each will stay open as a separate root with its descendants.' +
          (closing ? '' : ' The parent will also stay open.')
        $('accept').textContent = closing ? 'Close parent' : 'Stop tracking'
        $('accept').onclick = () => {
          dialog.close()
          act(op, node, affected)
        }
        $('cancel').onclick = () => dialog.close()
        dialog.showModal()
      } else refresh()
    } catch (e) {
      notice(e.message)
      refresh()
    }
  }
}
