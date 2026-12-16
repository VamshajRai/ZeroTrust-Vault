import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useVault } from '../context/VaultContext'
import ItemModal from '../components/ItemModal'
import ItemRow from '../components/ItemRow'
import Icon from '../components/Icon'
import { Empty, Msg, PageHead } from '../components/ui'

// "Vault" lists every credential; "Favourites" shows only the pinned ones.
export default function VaultPage({ favourites = false }) {
  const { items, loading, error, save, remove, toggleFavorite, copy } = useVault()
  const [query, setQuery] = useState('')
  const [modal, setModal] = useState(null) // null | { item? }
  const [params, setParams] = useSearchParams()

  // Deep links from other pages: /vault?new=1 and /vault?edit=<id>
  useEffect(() => {
    if (params.get('new')) { setModal({}); setParams({}, { replace: true }) }
  }, [params, setParams])
  useEffect(() => {
    const id = params.get('edit')
    if (!id || loading) return
    const it = items.find((i) => i.id === id)
    if (it && !it.corrupted) setModal({ item: it })
    setParams({}, { replace: true })
  }, [params, items, loading, setParams])

  // Search runs locally on decrypted data; the server cannot search ciphertext.
  const q = query.trim().toLowerCase()
  const matches = (i) => i.corrupted || ((!q || [i.data.name, i.data.url, i.data.username].some((v) => (v || '').toLowerCase().includes(q)))
    && (!favourites || i.data.favorite))
  const shown = items.filter(matches)
  const favs = shown.filter((i) => !i.corrupted && i.data.favorite)
  const rest = shown.filter((i) => i.corrupted || !i.data.favorite)

  const rows = (list) => (
    <div className="panel"><ul className="list">
      {list.map((i) => (
        <ItemRow key={i.id} item={i} onEdit={(it) => setModal({ item: it })} onDelete={remove} onCopy={copy} onFavorite={toggleFavorite} />
      ))}
    </ul></div>
  )

  const total = items.filter((i) => !i.corrupted && (!favourites || i.data.favorite)).length

  return (
    <>
      <PageHead title={favourites ? 'Favourites' : 'Vault'}
        subtitle={loading ? 'Decrypting…' : `${total} ${favourites ? 'pinned ' : ''}item${total === 1 ? '' : 's'}`}>
        <label className="search">
          <Icon name="search" size={16} />
          <span className="sr-only">Search</span>
          <input className="input" placeholder="Search vault" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {!favourites && <button className="btn btn-primary" onClick={() => setModal({})}><Icon name="plus" size={16} />Add item</button>}
      </PageHead>

      {loading && <p className="muted">Decrypting...</p>}
      {error && <Msg kind="err">{error}</Msg>}

      {!loading && !error && shown.length === 0 && (
        <div className="panel">
          {items.length && !favourites ? <Empty title="No matches">Nothing in your vault matches that search.</Empty>
                        : favourites ? <Empty title={items.length ? 'No favourites yet' : 'Your vault is empty'}>Pin the credentials you use most with the star, and they will show up here.</Empty>
              : <Empty title="Your vault is empty" action={<button className="btn btn-primary" onClick={() => setModal({})}><Icon name="plus" size={16} />Add your first item</button>}>
                Everything you save is encrypted in your browser before it is sent anywhere.
              </Empty>}
        </div>
      )}

      {favourites ? (shown.length > 0 && rows(shown)) : (
        <>
          {favs.length > 0 && <><h2 className="label group-title">★ Favourites</h2>{rows(favs)}</>}
          {rest.length > 0 && <>{favs.length > 0 && <h2 className="label group-title">All items</h2>}{rows(rest)}</>}
        </>
      )}

      {modal && <ItemModal initial={modal.item?.data} onSave={async (form) => { await save(form, modal.item); setModal(null) }} onClose={() => setModal(null)} />}
    </>
  )
}
