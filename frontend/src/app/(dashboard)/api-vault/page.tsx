'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { Check, Copy, ExternalLink, Loader2, Play, RefreshCw, Search, Send } from 'lucide-react'
import { FilterPills } from '@/components/flawik/filter-pills'
import { SegmentedControl } from '@/components/flawik/segmented-control'
import { StatusBadge } from '@/components/flawik/status-badge'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const TABS = [
  { value: 'live', label: 'Live data' },
  { value: 'catalog', label: 'Catalog' },
  { value: 'playground', label: 'Try a request' },
  { value: 'monitor', label: 'Status' },
] as const

const FIELD = 'rounded-lg border border-border bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none sm:text-sm'

function Widget({ title, source, failed, loading, children }: { title: string; source: string; failed?: boolean; loading?: boolean; children?: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col bg-card p-5">
      <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
      <div className="mt-3 flex-1 text-sm">
        {loading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Loading" />
          : failed ? <p className="text-muted-foreground">Could not load this right now.</p>
          : children}
      </div>
      <p className="mt-4 text-[13px] text-muted-foreground">From {source}</p>
    </section>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border py-2 last:border-0">
      <span className="min-w-0 truncate text-foreground">{label}</span>
      <span className="shrink-0 tabular-nums text-foreground">{children}</span>
    </div>
  )
}

/** Null means the service could not be reached. Nothing is made up in its place. */
async function getJson(url: string) {
  try {
    const res = await fetch(url)
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}

// --- API VAULT DATASET (Sampled across 40+ ApiVault categories) ---
interface ApiItem {
  id: string
  name: string
  description: string
  category: string
  url: string
  auth: 'No' | 'apiKey' | 'OAuth'
  https: boolean
  cors: 'yes' | 'no' | 'unknown'
  sampleEndpoint: string
}

const API_VAULT_CATEGORIES = [
  'All',
  'Animals',
  'Anime',
  'Blockchain & Crypto',
  'Books & Literature',
  'Business & Finance',
  'Development & Tools',
  'Entertainment & Games',
  'Environment & Weather',
  'Geocoding & Location',
  'Machine Learning & AI',
  'News & Media',
  'Science & Astronomy'
]

const API_VAULT_DATABASE: ApiItem[] = [
  {
    id: 'open-meteo',
    name: 'Open-Meteo Weather API',
    description: 'Free weather forecast API for non-commercial use with no API key required.',
    category: 'Environment & Weather',
    url: 'https://open-meteo.com',
    auth: 'No',
    https: true,
    cors: 'yes',
    sampleEndpoint: 'https://api.open-meteo.com/v1/forecast?latitude=52.52&longitude=13.41&current_weather=true'
  },
  {
    id: 'coingecko',
    name: 'CoinGecko Crypto API',
    description: 'Live cryptocurrency prices, market cap, volume, historical data and exchange statistics in INR & USD.',
    category: 'Blockchain & Crypto',
    url: 'https://www.coingecko.com/en/api',
    auth: 'No',
    https: true,
    cors: 'yes',
    sampleEndpoint: 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=inr,usd'
  },
  {
    id: 'cheapshark',
    name: 'CheapShark Game Deals API',
    description: 'Search for game prices and active deals across Steam, GreenManGaming, GOG and more.',
    category: 'Entertainment & Games',
    url: 'https://apidocs.cheapshark.com',
    auth: 'No',
    https: true,
    cors: 'yes',
    sampleEndpoint: 'https://www.cheapshark.com/api/1.0/deals?storeID=1&upperPrice=15'
  },
  {
    id: 'ipify',
    name: 'IPify IP Address API',
    description: 'A simple public API that returns your current public IP address in text or JSON format.',
    category: 'Geocoding & Location',
    url: 'https://www.ipify.org',
    auth: 'No',
    https: true,
    cors: 'yes',
    sampleEndpoint: 'https://api.ipify.org?format=json'
  },
  {
    id: 'cat-facts',
    name: 'Cat Facts API',
    description: 'Generates random cat facts and trivia for entertainment and sample apps.',
    category: 'Animals',
    url: 'https://catfact.ninja',
    auth: 'No',
    https: true,
    cors: 'yes',
    sampleEndpoint: 'https://catfact.ninja/fact'
  },
  {
    id: 'advice-slip',
    name: 'Advice Slip API',
    description: 'Provides random daily life advice and quotes for web applications.',
    category: 'News & Media',
    url: 'https://api.adviceslip.com',
    auth: 'No',
    https: true,
    cors: 'yes',
    sampleEndpoint: 'https://api.adviceslip.com/advice'
  },
  {
    id: 'agify',
    name: 'Agify.io Name Age Predictor',
    description: 'Predicts the estimated age of a person based on their first name using census data.',
    category: 'Development & Tools',
    url: 'https://agify.io',
    auth: 'No',
    https: true,
    cors: 'yes',
    sampleEndpoint: 'https://api.agify.io?name=michael'
  },
  {
    id: 'jikan-anime',
    name: 'Jikan MyAnimeList API',
    description: 'Unofficial MyAnimeList REST API for anime metadata, manga, episodes, and top rankings.',
    category: 'Anime',
    url: 'https://jikan.moe',
    auth: 'No',
    https: true,
    cors: 'yes',
    sampleEndpoint: 'https://api.jikan.moe/v4/anime/1'
  },
  {
    id: 'open-library',
    name: 'Open Library Books API',
    description: 'Search millions of books, authors, subjects, and read covers from Internet Archive.',
    category: 'Books & Literature',
    url: 'https://openlibrary.org/developers/api',
    auth: 'No',
    https: true,
    cors: 'yes',
    sampleEndpoint: 'https://openlibrary.org/api/books?bibkeys=ISBN:0451450523&format=json&jscmd=data'
  },
  {
    id: 'frankfurter',
    name: 'Frankfurter Exchange Rates',
    description: 'Free foreign exchange rates published by the European Central Bank.',
    category: 'Business & Finance',
    url: 'https://www.frankfurter.app',
    auth: 'No',
    https: true,
    cors: 'yes',
    sampleEndpoint: 'https://api.frankfurter.dev/v1/latest?from=USD&to=EUR,GBP,JPY,INR'
  },
  {
    id: 'wttr-in',
    name: 'Wttr.in Weather API',
    description: 'Console-oriented weather forecast service supporting simple JSON output.',
    category: 'Environment & Weather',
    url: 'https://wttr.in',
    auth: 'No',
    https: true,
    cors: 'yes',
    sampleEndpoint: 'https://wttr.in/London?format=j1'
  },
  {
    id: 'pokeapi',
    name: 'PokéAPI Pokemon Data',
    description: 'RESTful Pokémon API providing all Pokémon, moves, abilities, types and stats.',
    category: 'Entertainment & Games',
    url: 'https://pokeapi.co',
    auth: 'No',
    https: true,
    cors: 'yes',
    sampleEndpoint: 'https://pokeapi.co/api/v2/pokemon/pikachu'
  }
]

export default function ApiVaultPage() {
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]['value']>('live')

  // --- CURRENCY PREFERENCE (INR ₹ default) ---
  const [currencyUnit, setCurrencyUnit] = useState<'INR' | 'USD'>('INR')

  // --- CATALOG STATE ---
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [authFilter, setAuthFilter] = useState<string>('All')

  // --- PLAYGROUND STATE ---
  const [endpointUrl, setEndpointUrl] = useState('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=inr,usd')
  const [httpMethod, setHttpMethod] = useState<'GET' | 'POST'>('GET')
  const [requestHeaders, setRequestHeaders] = useState('{\n  "Accept": "application/json"\n}')
  const [requestBody, setRequestBody] = useState('')
  const [isExecuting, setIsExecuting] = useState(false)
  const [responseStatus, setResponseStatus] = useState<number | null>(null)
  const [responseTime, setResponseTime] = useState<number | null>(null)
  const [responseHeaders, setResponseHeaders] = useState<Record<string, string> | null>(null)
  const [responseBody, setResponseBody] = useState<string | null>(null)
  const [snippetLanguage, setSnippetLanguage] = useState<'js' | 'python' | 'curl'>('js')
  const [copiedSnippet, setCopiedSnippet] = useState(false)

  // --- LIVE DASHBOARD / MASHUP STATE ---
  const [cryptoData, setCryptoData] = useState<any>(null)
  const [liveLoading, setLiveLoading] = useState(true)
  const [currencyData, setCurrencyData] = useState<Record<string, number> | null>(null)
  const usdToInrRate = currencyData?.INR
  const [amountInr, setAmountInr] = useState('1000')
  const [gameDeals, setGameDeals] = useState<any[]>([])
  const [ipInfo, setIpInfo] = useState<any>(null)
  const [quoteData, setQuoteData] = useState<{ advice: string; id: number } | null>(null)
  const [catFact, setCatFact] = useState<string | null>(null)
  const [qrInputText, setQrInputText] = useState('https://agentcampus.vercel.app')

  // --- HEALTH MONITOR STATE ---
  const [pingResults, setPingResults] = useState<Record<string, { status: 'online' | 'offline' | 'testing'; ms?: number; code?: number }>>({})

  // Filter Catalog
  const filteredApis = API_VAULT_DATABASE.filter((apiItem) => {
    const matchesSearch =
      apiItem.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      apiItem.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      apiItem.category.toLowerCase().includes(searchQuery.toLowerCase())

    const matchesCategory = selectedCategory === 'All' || apiItem.category === selectedCategory
    const matchesAuth = authFilter === 'All' || apiItem.auth === authFilter

    return matchesSearch && matchesCategory && matchesAuth
  })

  const loadDashboardData = useCallback(async () => {
    setLiveLoading(true)
    const [crypto, rates, deals, ip, advice, cat] = await Promise.all([
      getJson('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,cardano,dogecoin&vs_currencies=inr,usd&include_24hr_change=true'),
      getJson('https://api.frankfurter.dev/v1/latest?from=USD&to=EUR,GBP,JPY,INR,CAD'),
      getJson('https://www.cheapshark.com/api/1.0/deals?storeID=1&upperPrice=25&pageSize=4'),
      getJson('https://api.ipify.org?format=json'),
      getJson('https://api.adviceslip.com/advice'),
      getJson('https://catfact.ninja/fact'),
    ])
    setCryptoData(crypto)
    setCurrencyData(rates?.rates ?? null)
    setGameDeals(Array.isArray(deals) ? deals : [])
    setIpInfo(ip)
    setQuoteData(advice?.slip ?? null)
    setCatFact(cat?.fact ?? null)
    setLiveLoading(false)
  }, [])

  useEffect(() => {
    loadDashboardData()
  }, [loadDashboardData])

  // Playground Execution
  const handleExecuteRequest = async () => {
    setIsExecuting(true)
    setResponseStatus(null)
    setResponseTime(null)
    setResponseHeaders(null)
    setResponseBody(null)

    const startTime = performance.now()

    try {
      let parsedHeaders = {}
      try {
        if (requestHeaders.trim()) {
          parsedHeaders = JSON.parse(requestHeaders)
        }
      } catch {
        // ignore invalid headers JSON
      }

      const options: RequestInit = {
        method: httpMethod,
        headers: parsedHeaders
      }

      if (httpMethod === 'POST' && requestBody) {
        options.body = requestBody
      }

      const res = await fetch(endpointUrl, options)
      const endTime = performance.now()

      setResponseStatus(res.status)
      setResponseTime(Math.round(endTime - startTime))

      const headersObj: Record<string, string> = {}
      res.headers.forEach((val, key) => {
        headersObj[key] = val
      })
      setResponseHeaders(headersObj)

      const text = await res.text()
      try {
        const json = JSON.parse(text)
        setResponseBody(JSON.stringify(json, null, 2))
      } catch {
        setResponseBody(text)
      }
    } catch (err: any) {
      const endTime = performance.now()
      setResponseTime(Math.round(endTime - startTime))
      setResponseStatus(0)
      setResponseBody(`Error executing request: ${err.message}\nNote: Check if the endpoint allows CORS requests from web browsers.`)
    } finally {
      setIsExecuting(false)
    }
  }

  // Health Ping Test
  const handleRunHealthCheck = async () => {
    const initial: Record<string, { status: 'testing' }> = {}
    API_VAULT_DATABASE.forEach((apiItem) => {
      initial[apiItem.id] = { status: 'testing' }
    })
    setPingResults(initial)

    for (const apiItem of API_VAULT_DATABASE) {
      const startTime = performance.now()
      try {
        const res = await fetch(apiItem.sampleEndpoint, { method: 'GET' })
        const endTime = performance.now()
        setPingResults((prev) => ({
          ...prev,
          [apiItem.id]: {
            status: res.ok ? 'online' : 'offline',
            ms: Math.round(endTime - startTime),
            code: res.status
          }
        }))
      } catch {
        const endTime = performance.now()
        setPingResults((prev) => ({
          ...prev,
          [apiItem.id]: {
            status: 'offline',
            ms: Math.round(endTime - startTime),
            code: 0
          }
        }))
      }
    }
  }

  // Generate Code Snippets
  const getCodeSnippet = () => {
    if (snippetLanguage === 'js') {
      return `// JavaScript (Fetch API)\nfetch("${endpointUrl}", {\n  method: "${httpMethod}"${requestHeaders ? `,\n  headers: ${requestHeaders}` : ''}\n})\n  .then(response => response.json())\n  .then(data => console.log(data))\n  .catch(error => console.error('Error:', error));`
    } else if (snippetLanguage === 'python') {
      return `# Python (requests library)\nimport requests\n\nurl = "${endpointUrl}"\nheaders = ${requestHeaders || '{}'}\n\nresponse = requests.request("${httpMethod}", url, headers=headers)\nprint(response.status_code)\nprint(response.json())`
    } else {
      return `# cURL Command\ncurl -X ${httpMethod} "${endpointUrl}" \\\n  -H "Accept: application/json"`
    }
  }

  const copySnippet = () => {
    navigator.clipboard.writeText(getCodeSnippet())
    setCopiedSnippet(true)
    setTimeout(() => setCopiedSnippet(false), 2000)
  }

  const sendToPlayground = (sampleEndpoint: string) => {
    setEndpointUrl(sampleEndpoint)
    setActiveTab('playground')
  }

  const formatPrice = (usd: number, inr?: number) => {
    const rupees = inr ?? (usdToInrRate ? usd * usdToInrRate : undefined)
    if (currencyUnit === 'INR' && rupees !== undefined) return `₹${Math.round(rupees).toLocaleString('en-IN')}`
    return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }

  const amountInUsd = usdToInrRate ? (parseFloat(amountInr) || 0) / usdToInrRate : 0

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-5">
      <PageHeader title="API explorer" description="Live data from free public APIs, and a place to try them out." />
      <SegmentedControl options={TABS} value={activeTab} onChange={setActiveTab} label="Section" />

      {activeTab === 'live' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <SegmentedControl
              options={[{ value: 'INR', label: '₹ Rupees' }, { value: 'USD', label: '$ Dollars' }]}
              value={currencyUnit}
              onChange={setCurrencyUnit}
              label="Currency"
            />
            <Button variant="outline" size="sm" className="h-9 gap-2" onClick={loadDashboardData} disabled={liveLoading}>
              <RefreshCw className={cn('h-4 w-4', liveLoading && 'animate-spin')} /> Refresh
            </Button>
          </div>

          <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-2 lg:grid-cols-3">
            <Widget title="Crypto prices" source="CoinGecko" loading={liveLoading && !cryptoData} failed={!cryptoData}>
              {cryptoData && Object.entries(cryptoData).map(([coin, value]: [string, any]) => {
                const change = (currencyUnit === 'INR' ? value.inr_24h_change : undefined) ?? value.usd_24h_change
                return (
                  <Row key={coin} label={coin.charAt(0).toUpperCase() + coin.slice(1)}>
                    {formatPrice(value.usd, value.inr)}
                    {typeof change === 'number' && (
                      <span className={cn('ml-2 inline-block w-14 text-right text-[13px]', change >= 0 ? 'text-[#187352]' : 'text-destructive')}>
                        {change >= 0 ? '+' : ''}{change.toFixed(2)}%
                      </span>
                    )}
                  </Row>
                )
              })}
            </Widget>

            <Widget title="Convert rupees" source="Frankfurter" loading={liveLoading && !currencyData} failed={!usdToInrRate}>
              <label className="flex items-center gap-2 pb-1">
                <span className="text-muted-foreground">₹</span>
                <input type="number" min="0" inputMode="decimal" value={amountInr} onChange={(e) => setAmountInr(e.target.value)} aria-label="Amount in rupees" className={cn(FIELD, 'h-9 w-full tabular-nums')} />
              </label>
              <Row label="US dollar">${amountInUsd.toFixed(2)}</Row>
              {currencyData?.EUR && <Row label="Euro">€{(amountInUsd * currencyData.EUR).toFixed(2)}</Row>}
              {currencyData?.GBP && <Row label="British pound">£{(amountInUsd * currencyData.GBP).toFixed(2)}</Row>}
              {currencyData?.JPY && <Row label="Japanese yen">¥{(amountInUsd * currencyData.JPY).toFixed(0)}</Row>}
            </Widget>

            <Widget title="Game deals" source="CheapShark" loading={liveLoading && !gameDeals.length} failed={!gameDeals.length}>
              {gameDeals.map((deal) => (
                <Row key={deal.dealID || deal.title} label={deal.title}>
                  <s className="mr-2 text-[13px] text-muted-foreground">{formatPrice(parseFloat(deal.normalPrice) || 0)}</s>
                  {formatPrice(parseFloat(deal.salePrice) || 0)}
                </Row>
              ))}
            </Widget>

            <Widget title="Advice of the moment" source="Advice Slip and Cat Facts" loading={liveLoading && !quoteData} failed={!quoteData && !catFact}>
              {quoteData && <p className="leading-6 text-foreground">{quoteData.advice}</p>}
              {catFact && <p className="mt-3 leading-6 text-muted-foreground">{catFact}</p>}
            </Widget>

            <Widget title="Your public IP address" source="ipify" loading={liveLoading && !ipInfo} failed={!ipInfo?.ip}>
              <p className="font-mono text-foreground">{ipInfo?.ip}</p>
            </Widget>

            <Widget title="QR code" source="goQR.me">
              <input type="text" value={qrInputText} onChange={(e) => setQrInputText(e.target.value)} placeholder="Text or link" aria-label="Text for the QR code" className={cn(FIELD, 'h-9 w-full')} />
              {qrInputText.trim() && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(qrInputText)}`} alt={`QR code for ${qrInputText}`} className="mt-3 h-28 w-28 bg-white" />
              )}
            </Widget>
          </div>
        </div>
      )}

      {activeTab === 'catalog' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input type="search" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search APIs" aria-label="Search APIs" className={cn(FIELD, 'h-10 w-full pl-9')} />
            </div>
            <select value={authFilter} onChange={(e) => setAuthFilter(e.target.value)} aria-label="Sign-in needed" className={cn(FIELD, 'h-10')}>
              <option value="All">Any sign-in</option>
              <option value="No">No key needed</option>
              <option value="apiKey">API key</option>
              <option value="OAuth">OAuth</option>
            </select>
          </div>
          <FilterPills
            label="Category"
            options={API_VAULT_CATEGORIES.filter((category) => category === 'All' || API_VAULT_DATABASE.some((item) => item.category === category)).map((category) => ({ value: category, label: category }))}
            value={selectedCategory}
            onChange={setSelectedCategory}
          />
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {filteredApis.length === 0 && <li className="px-5 py-10 text-center text-sm text-muted-foreground">Nothing matches your search.</li>}
            {filteredApis.map((apiItem) => (
              <li key={apiItem.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium text-foreground">{apiItem.name}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{apiItem.description}</p>
                  <p className="mt-1 text-[13px] text-muted-foreground">
                    {apiItem.category}, {apiItem.auth === 'No' ? 'no key needed' : apiItem.auth === 'apiKey' ? 'needs an API key' : 'needs OAuth'}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button asChild variant="ghost" size="sm" className="h-9 gap-1.5">
                    <a href={apiItem.url} target="_blank" rel="noopener noreferrer">Docs <ExternalLink className="h-3.5 w-3.5" /></a>
                  </Button>
                  <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => sendToPlayground(apiItem.sampleEndpoint)}>
                    <Play className="h-3.5 w-3.5" /> Try it
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {activeTab === 'playground' && (
        <div className="space-y-4">
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault()
              void handleExecuteRequest()
            }}
          >
            <select value={httpMethod} onChange={(e) => setHttpMethod(e.target.value as 'GET' | 'POST')} aria-label="Method" className={cn(FIELD, 'h-10')}>
              <option value="GET">GET</option>
              <option value="POST">POST</option>
            </select>
            <input type="text" value={endpointUrl} onChange={(e) => setEndpointUrl(e.target.value)} aria-label="Address" placeholder="https://api.example.com/endpoint" className={cn(FIELD, 'h-10 min-w-0 flex-1 font-mono')} />
            <Button type="submit" disabled={isExecuting || !endpointUrl.trim()} className="h-10 gap-2">
              {isExecuting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send
            </Button>
          </form>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-foreground">Headers (JSON)</span>
                <textarea rows={4} value={requestHeaders} onChange={(e) => setRequestHeaders(e.target.value)} className={cn(FIELD, 'w-full py-2 font-mono')} />
              </label>
              {httpMethod === 'POST' && (
                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-foreground">Body</span>
                  <textarea rows={5} value={requestBody} onChange={(e) => setRequestBody(e.target.value)} placeholder='{"key": "value"}' className={cn(FIELD, 'w-full py-2 font-mono')} />
                </label>
              )}
            </div>
            <div className="min-w-0">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <SegmentedControl options={[{ value: 'js', label: 'JavaScript' }, { value: 'python', label: 'Python' }, { value: 'curl', label: 'cURL' }]} value={snippetLanguage} onChange={setSnippetLanguage} label="Code language" />
                <Button variant="ghost" size="sm" className="h-9 gap-1.5" onClick={copySnippet}>
                  {copiedSnippet ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copiedSnippet ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-border bg-card p-3 text-[13px] leading-6 text-foreground">{getCodeSnippet()}</pre>
            </div>
          </div>

          <section>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <h2 className="text-[13px] font-medium text-foreground">Response</h2>
              {responseStatus !== null && (
                <StatusBadge tone={responseStatus >= 200 && responseStatus < 300 ? 'ok' : 'error'}>
                  {responseStatus || 'No response'}{responseTime ? ` in ${responseTime} ms` : ''}
                </StatusBadge>
              )}
            </div>
            <div className="max-h-[420px] min-h-[140px] overflow-auto rounded-lg border border-border bg-card p-4 text-[13px]">
              {isExecuting ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Loading" />
                : responseBody !== null ? <pre className="whitespace-pre-wrap break-words leading-6 text-foreground">{responseBody}</pre>
                : <p className="text-muted-foreground">Send a request to see the answer here.</p>}
            </div>
            {responseHeaders && Object.keys(responseHeaders).length > 0 && (
              <details className="mt-2 text-[13px] text-muted-foreground">
                <summary className="w-fit cursor-pointer hover:text-foreground">Response headers</summary>
                <dl className="mt-2 space-y-1 font-mono">
                  {Object.entries(responseHeaders).map(([key, value]) => <div key={key} className="break-all"><dt className="inline text-foreground">{key}:</dt> <dd className="inline">{value}</dd></div>)}
                </dl>
              </details>
            )}
          </section>
        </div>
      )}

      {activeTab === 'monitor' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Calls each API from your browser and times the answer.</p>
            <Button size="sm" className="h-9 shrink-0" onClick={handleRunHealthCheck} disabled={Object.values(pingResults).some((ping) => ping.status === 'testing')}>Check all</Button>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {API_VAULT_DATABASE.map((apiItem) => {
              const ping = pingResults[apiItem.id]
              return (
                <li key={apiItem.id} className="flex items-center gap-4 px-5 py-3 text-sm">
                  <span className="min-w-0 flex-1 truncate text-foreground">{apiItem.name}</span>
                  {ping?.ms ? <span className="tabular-nums text-muted-foreground">{ping.ms} ms</span> : null}
                  {!ping ? <StatusBadge tone="off">Not checked</StatusBadge>
                    : ping.status === 'testing' ? <StatusBadge tone="busy">Checking</StatusBadge>
                    : ping.status === 'online' ? <StatusBadge tone="ok">Working</StatusBadge>
                    : <StatusBadge tone="error">{ping.code ? `Error ${ping.code}` : 'Blocked or offline'}</StatusBadge>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
