'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  AlertCircle, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudSnow, CloudSun,
  Loader2, MapPin, RefreshCw, Search, Send, Sun,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FilterPills } from '@/components/flawik/filter-pills'
import { SegmentedControl } from '@/components/flawik/segmented-control'
import { Thinking } from '@/components/flawik/thinking'
import { PageHeader } from '@/components/page-header'
import { readReply } from '@/lib/api'
import { getAccessToken } from '@/lib/auth-store'

const VIEWS = [
  { value: 'weather', label: 'Weather' },
  { value: 'news', label: 'News' },
  { value: 'chat', label: 'Ask' },
] as const

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000'

const RSS_FEEDS: Record<string, string> = {
  World: 'https://feeds.bbci.co.uk/news/world/rss.xml',
  Technology: 'https://techcrunch.com/feed/',
  Science: 'https://rss.nytimes.com/services/xml/rss/nyt/Science.xml',
  Business: 'https://feeds.bbci.co.uk/news/business/rss.xml',
  Health: 'https://feeds.bbci.co.uk/news/health/rss.xml',
  Sports: 'https://feeds.bbci.co.uk/sport/rss.xml',
  'AI/Tech': 'https://hnrss.org/frontpage',
}

async function apiFetch<T>(endpoint: string, opts: RequestInit = {}): Promise<T> {
  const token = getAccessToken()
  const headers: Record<string, string> = {}
  if (token) headers['Authorization'] = `Bearer ${token}`
  if (!(opts.body instanceof FormData) && opts.method !== 'GET') {
    headers['Content-Type'] = 'application/json'
  }
  const res = await fetch(`${BACKEND_URL}${endpoint}`, {
    ...opts,
    headers: { ...headers, ...(opts.headers as Record<string, string> | undefined) },
  })
  return readReply<T>(res)
}

// Direct weather fetch fallback from wttr.in
async function fetchDirectWeather(city: string): Promise<WeatherResponse> {
  const res = await fetch(`https://wttr.in/${encodeURIComponent(city.trim())}?format=j1`)
  if (!res.ok) throw new Error('Weather fetch failed')
  const data = await res.json()
  const cur = data.current_condition?.[0] ?? {}
  const nearest = data.nearest_area?.[0] ?? {}
  const area = nearest.areaName?.[0]?.value ?? city
  const country = nearest.country?.[0]?.value ?? ''

  const forecast = (data.weather ?? []).slice(0, 3).map((day: any) => {
    const hourly = day.hourly ?? []
    const desc = hourly[4]?.weatherDesc?.[0]?.value ?? 'Clear'
    const chanceRain = hourly[4]?.chanceofrain ?? '0'
    return {
      date: day.date ?? '',
      maxTempC: parseInt(day.maxtempC ?? '0'),
      minTempC: parseInt(day.mintempC ?? '0'),
      description: desc,
      chanceOfRain: parseInt(chanceRain),
      hourly: hourly.filter((_: any, idx: number) => idx % 2 === 0).slice(0, 4).map((h: any) => ({
        time: h.time ?? '',
        tempC: parseInt(h.tempC ?? '0'),
        desc: h.weatherDesc?.[0]?.value ?? '',
        chanceOfRain: parseInt(h.chanceofrain ?? '0'),
      }))
    }
  })

  return {
    success: true,
    city: area,
    country: country,
    current: {
      description: cur.weatherDesc?.[0]?.value ?? 'Clear',
      tempC: parseInt(cur.temp_C ?? '0'),
      tempF: parseInt(cur.temp_F ?? '0'),
      feelsLikeC: parseInt(cur.FeelsLikeC ?? '0'),
      humidity: parseInt(cur.humidity ?? '0'),
      windKmph: parseInt(cur.windspeedKmph ?? '0'),
      windDir: cur.winddir16Point ?? 'N',
      visibilityKm: parseInt(cur.visibility ?? '0'),
      uvIndex: cur.uvIndex ?? '0',
      pressureHpa: cur.pressure ?? '1013',
      weatherCode: parseInt(cur.weatherCode ?? '116'),
    },
    forecast,
  }
}

// Direct news fetch fallback from rss2json
async function fetchDirectNews(category: string): Promise<NewsResponse> {
  const feedUrl = RSS_FEEDS[category] ?? RSS_FEEDS.World ?? 'https://feeds.bbci.co.uk/news/world/rss.xml'
  const res = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feedUrl)}`)
  if (!res.ok) throw new Error('News fetch failed')
  const data = await res.json()
  const items = Array.isArray(data.items) ? data.items : []
  const articles = items.map((item: any) => ({
    title: (item.title || '').replace(/<[^>]+>/g, '').trim(),
    link: item.link || '',
    description: (item.description || item.content || '').replace(/<[^>]+>/g, '').trim().slice(0, 300),
    pubDate: item.pubDate || '',
  })).filter((a: any) => a.title && a.link)

  return {
    success: true,
    category,
    categories: Object.keys(RSS_FEEDS),
    articles,
  }
}

// ── Types ──────────────────────────────────────────────────────────────────

interface WeatherCurrent {
  description: string
  tempC: number
  tempF: number
  feelsLikeC: number
  humidity: number
  windKmph: number
  windDir: string
  visibilityKm: number
  uvIndex: string | number
  pressureHpa: string | number
  weatherCode: number
}

interface ForecastHour {
  time: string
  tempC: number
  desc: string
  chanceOfRain: number
}

interface ForecastDay {
  date: string
  maxTempC: number
  minTempC: number
  description: string
  chanceOfRain: number
  hourly: ForecastHour[]
}

interface WeatherResponse {
  success: boolean
  city: string
  country: string
  current: WeatherCurrent | null
  forecast: ForecastDay[]
}

interface Article {
  title: string
  link: string
  description: string
  pubDate: string
}

interface NewsResponse {
  success: boolean
  category: string
  categories: string[]
  articles: Article[]
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  ts: Date
}

// ── Weather Code Helper ──────────────────────────────────────────────────

function WeatherIcon({ code, className }: { code?: number; className?: string }) {
  const c = code ?? 116
  // Codes from wttr.in / World Weather Online.
  if (c <= 113) return <Sun className={className} />
  if (c <= 119) return <CloudSun className={className} />
  if ([143, 149, 248, 260].includes(c)) return <CloudFog className={className} />
  if ([200, 386, 389, 392, 395].includes(c)) return <CloudLightning className={className} />
  if ([179, 182, 227, 230, 317, 320, 323, 326, 329, 332, 335, 338, 350, 362, 365, 368, 371, 374, 377].includes(c)) return <CloudSnow className={className} />
  if (c >= 176) return <CloudDrizzle className={className} />
  return <Cloud className={className} />
}

function uvLabel(uv: string | number) {
  const n = Number(uv)
  if (n <= 2) return 'Low'
  if (n <= 5) return 'Moderate'
  if (n <= 7) return 'High'
  return 'Very high'
}

// ── Markdown renderer ──────────────────────────────────────────────────────

function MiniMarkdown({ text }: { text: string }) {
  const lines = (text || '').split('\n')
  return (
    <div className="min-w-0 max-w-full space-y-1.5 break-words text-xs leading-relaxed [overflow-wrap:anywhere] sm:text-sm">
      {lines.map((line, i) => {
        if (line.startsWith('### ')) return <h3 key={i} className="text-sm font-semibold text-foreground mt-3 mb-1">{line.slice(4)}</h3>
        if (line.startsWith('## ')) return <h2 key={i} className="text-base font-bold text-foreground mt-4 mb-1">{line.slice(3)}</h2>
        if (line.startsWith('# ')) return <h1 key={i} className="text-lg font-bold text-foreground mt-4 mb-2">{line.slice(2)}</h1>
        if (line.startsWith('> ')) return <blockquote key={i} className="border-l-2 border-primary/50 pl-3 text-muted-foreground italic my-1">{line.slice(2)}</blockquote>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-foreground">{line.slice(2)}</li>
        if (line.startsWith('| ') && !line.startsWith('|---')) {
          const cells = line.split('|').filter(Boolean).map(c => c.trim())
          return <div key={i} className="flex gap-2 text-xs py-0.5">{cells.map((c, j) => <span key={j} className="flex-1 text-foreground">{c}</span>)}</div>
        }
        if (line.startsWith('|---')) return null
        const escaped = line
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;')
        const inline = escaped
          .replace(/\*\*(.+?)\*\*/g, '<strong class="font-semibold text-foreground">$1</strong>')
          .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="break-all text-primary hover:underline font-medium">$1</a>')
          .replace(/`([^`]+)`/g, '<code class="break-all bg-muted px-1 py-0.5 rounded text-xs font-mono">$1</code>')
        return (
          <p key={i} className="text-foreground/90"
            dangerouslySetInnerHTML={{ __html: inline || '\u00a0' }} />
        )
      })}
    </div>
  )
}

const QUICK_QUERIES = [
  "What's the weather like in India today?",
  'Will it rain in Mumbai this week?',
  'What are the top world news headlines?',
  'What is new in AI and technology?',
  'What are the top business stories today?',
  'Is there any interesting science news?',
]

// ── Main component ─────────────────────────────────────────────────────────

export default function WeatherNewsPage() {
  // Weather state
  const [city, setCity] = useState('India')
  const [cityInput, setCityInput] = useState('India')
  const [weather, setWeather] = useState<WeatherResponse | null>(null)
  const [weatherLoading, setWeatherLoading] = useState(false)
  const [weatherError, setWeatherError] = useState<string | null>(null)

  // News state
  const [newsCategory, setNewsCategory] = useState('World')
  const [news, setNews] = useState<NewsResponse | null>(null)
  const [newsLoading, setNewsLoading] = useState(false)
  const [newsError, setNewsError] = useState<string | null>(null)
  const [categories, setCategories] = useState<string[]>(Object.keys(RSS_FEEDS))

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const chatEndRef = useRef<HTMLDivElement>(null)

  // Active tab
  const [tab, setTab] = useState<'weather' | 'news' | 'chat'>('weather')

  // Auto-scroll chat
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, chatLoading])

  // Fetch categories on mount
  useEffect(() => {
    apiFetch<{ categories?: string[] }>('/api/weather-news/categories')
      .then(r => {
        if (r && Array.isArray(r.categories) && r.categories.length > 0) {
          setCategories(r.categories)
        }
      })
      .catch(() => {})
  }, [])

  // Fetch weather with resilient fallback
  const fetchWeather = useCallback(async (c: string) => {
    if (!c.trim()) return
    setWeatherLoading(true)
    setWeatherError(null)
    try {
      const data = await apiFetch<WeatherResponse>(`/api/weather-news/weather?city=${encodeURIComponent(c.trim())}`)
      if (data && data.success && data.current) {
        setWeather({
          ...data,
          forecast: Array.isArray(data.forecast)
            ? data.forecast.map(d => ({ ...d, hourly: Array.isArray(d.hourly) ? d.hourly : [] }))
            : []
        })
        return
      }
      throw new Error('Backend fallback')
    } catch {
      try {
        const fallbackData = await fetchDirectWeather(c)
        setWeather(fallbackData)
      } catch {
        setWeatherError('Failed to fetch weather data. Please check your internet connection.')
      }
    } finally {
      setWeatherLoading(false)
    }
  }, [])

  // Fetch news with resilient fallback
  const fetchNews = useCallback(async (cat: string) => {
    setNewsLoading(true)
    setNewsError(null)
    try {
      const data = await apiFetch<NewsResponse>(`/api/weather-news/news?category=${encodeURIComponent(cat)}`)
      if (data && data.success && Array.isArray(data.articles) && data.articles.length > 0) {
        setNews(data)
        return
      }
      throw new Error('Backend fallback')
    } catch {
      try {
        const fallbackNews = await fetchDirectNews(cat)
        setNews(fallbackNews)
      } catch {
        setNewsError('Failed to fetch news. Please check your internet connection.')
      }
    } finally {
      setNewsLoading(false)
    }
  }, [])

  // Load initial data
  useEffect(() => { fetchWeather('India') }, [fetchWeather])
  useEffect(() => { fetchNews('World') }, [fetchNews])

  const sendChat = useCallback(async (q?: string) => {
    const query = (q ?? chatInput).trim()
    if (!query || chatLoading) return

    const userMsg: ChatMessage = { id: Date.now().toString(), role: 'user', content: query, ts: new Date() }
    setMessages(prev => [...prev, userMsg])
    setChatInput('')
    setChatLoading(true)

    try {
      const res = await apiFetch<{ success: boolean; output: string }>('/api/weather-news/ask', {
        method: 'POST',
        body: JSON.stringify({ query, city, news_category: newsCategory }),
      })
      if (res && res.output) {
        setMessages(prev => [...prev, {
          id: Date.now().toString() + 'r',
          role: 'assistant',
          content: res.output,
          ts: new Date(),
        }])
        return
      }
      throw new Error('Empty answer')
    } catch {
      setMessages(prev => [...prev, {
        id: Date.now().toString() + 'e',
        role: 'assistant',
        content: 'The agent could not answer right now. Please try again in a moment.',
        ts: new Date(),
      }])
    } finally {
      setChatLoading(false)
    }
  }, [chatInput, chatLoading, city, newsCategory, weather, news])

  const cur = weather?.current
  const uv = cur ? uvLabel(cur.uvIndex) : null
  const articles = news?.articles ?? []
  const forecast = weather?.forecast ?? []

  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl space-y-6">
      <PageHeader
        title="Weather and news"
        description="Current conditions, a three-day forecast and today's headlines."
        actions={<SegmentedControl options={VIEWS} value={tab} onChange={setTab} label="View" />}
      />

      {/* ══ WEATHER TAB ════════════════════════════════════════════════ */}
      {tab === 'weather' && (
        <div className="space-y-6">
          {/* Search bar */}
          <div className="flex items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={cityInput}
                onChange={e => setCityInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { setCity(cityInput); fetchWeather(cityInput) } }}
                placeholder="Enter city name..."
                className="pl-9 text-xs sm:text-sm"
              />
            </div>
            <Button
              onClick={() => { setCity(cityInput); fetchWeather(cityInput) }}
              disabled={weatherLoading}
              size="sm"
              className="gap-2 text-xs"
            >
              {weatherLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              Search
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => fetchWeather(city)}
              disabled={weatherLoading}
              title="Refresh weather"
              className="h-9 w-9 shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-muted-foreground ${weatherLoading ? 'animate-spin' : ''}`} />
            </Button>
          </div>

          {weatherError && (
            <Card className="border-destructive/40 bg-destructive/5">
              <CardContent className="p-4 flex items-center gap-3">
                <AlertCircle className="h-5 w-5 text-destructive shrink-0" />
                <p className="text-xs sm:text-sm text-destructive">{weatherError}</p>
              </CardContent>
            </Card>
          )}

          {weatherLoading && !weather && (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-xs text-muted-foreground">Loading weather data...</p>
            </div>
          )}

          {weather && cur && (
            <div className="space-y-6">
              <section className="rounded-xl border border-border bg-card p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-[15px] font-medium text-foreground">{weather.city}{weather.country ? `, ${weather.country}` : ''}</h2>
                    <p className="mt-2 text-5xl font-semibold tabular-nums text-foreground sm:text-6xl">{cur.tempC}°</p>
                    <p className="mt-2 text-[15px] text-foreground">{cur.description}, feels like {cur.feelsLikeC}°C</p>
                  </div>
                  <WeatherIcon code={cur.weatherCode} className="h-14 w-14 text-muted-foreground sm:h-16 sm:w-16" />
                </div>
                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border pt-5 sm:grid-cols-3 lg:grid-cols-5">
                  {[
                    ['Humidity', `${cur.humidity}%`],
                    ['Wind', `${cur.windKmph} km/h ${cur.windDir}`],
                    ['Visibility', `${cur.visibilityKm} km`],
                    ['Pressure', `${cur.pressureHpa} hPa`],
                    ['UV index', `${cur.uvIndex}, ${uv?.toLowerCase()}`],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-[13px] text-muted-foreground">{label}</dt>
                      <dd className="mt-0.5 text-[15px] tabular-nums text-foreground">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>

              {/* 3-Day Forecast */}
              {forecast.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-[15px] font-semibold text-foreground">Next three days</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {forecast.map((day) => {
                      const hourly = day?.hourly ?? []
                      return (
                        <Card key={day.date} className="shadow-xs border-border">
                          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
                            <CardTitle className="text-xs sm:text-sm font-semibold">
                              {new Date(day.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                            </CardTitle>
                            <span className="text-[13px] text-muted-foreground">{day.chanceOfRain}% rain</span>
                          </CardHeader>
                          <CardContent className="p-4 pt-1">
                            <p className="text-xs text-muted-foreground mb-3">{day.description}</p>
                            <div className="flex items-baseline justify-between pt-2 border-t border-border">
                              <span className="text-lg font-bold text-foreground">{day.maxTempC}°C</span>
                              <span className="text-xs text-muted-foreground">Min {day.minTempC}°C</span>
                            </div>

                            {hourly.length > 0 && (
                              <div className="grid grid-cols-4 gap-1 mt-3 pt-3 border-t border-border/60">
                                {hourly.map((h, hi) => (
                                  <div key={hi} className="text-center">
                                    <p className="text-xs text-muted-foreground">{String(Math.floor(parseInt(h.time || '0') / 100)).padStart(2, '0')}:00</p>
                                    <p className="text-xs font-semibold text-foreground">{h.tempC}°</p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ══ NEWS TAB ═══════════════════════════════════════════════════ */}
      {tab === 'news' && (
        <div className="space-y-6">
          {/* Category Filter Badges */}
          <div className="flex items-center gap-2">
            <FilterPills
              label="Topic"
              options={categories.map((category) => ({ value: category, label: category }))}
              value={newsCategory}
              onChange={(category) => {
                setNewsCategory(category)
                fetchNews(category)
              }}
              className="flex-1"
            />
            <Button
              variant="outline"
              size="icon"
              onClick={() => fetchNews(newsCategory)}
              disabled={newsLoading}
              title="Refresh news"
              className="h-9 w-9 shrink-0"
            >
              <RefreshCw className={`h-3 w-3 text-muted-foreground ${newsLoading ? 'animate-spin' : ''}`} />
            </Button>
          </div>

          {newsError && (
            <Card className="border-destructive/40 bg-destructive/5">
              <CardContent className="p-4 flex items-center gap-3">
                <AlertCircle className="h-5 w-5 text-destructive shrink-0" />
                <p className="text-xs sm:text-sm text-destructive">{newsError}</p>
              </CardContent>
            </Card>
          )}

          {newsLoading && !news && (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-xs text-muted-foreground">Fetching news headlines...</p>
            </div>
          )}

          {news && (
            <div className="space-y-4">
              {articles.length === 0 ? (
                <p className="rounded-xl border border-dashed border-foreground/15 px-6 py-12 text-center text-sm text-muted-foreground">No articles for this topic right now. Try another one.</p>
              ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                  {articles.map((article, i) => (
                    <li key={i}>
                      <a href={article.link || undefined} target="_blank" rel="noopener noreferrer" className="group block px-5 py-4 hover:bg-secondary">
                        <span className="block text-[15px] font-medium leading-6 text-foreground group-hover:underline">{article.title}</span>
                        {article.description && <span className="mt-1 line-clamp-2 block text-sm leading-6 text-muted-foreground">{article.description}</span>}
                        {article.pubDate && <span className="mt-1.5 block text-[13px] text-muted-foreground">{article.pubDate.slice(0, 22)}</span>}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* ══ CHAT TAB ═══════════════════════════════════════════════════ */}
      {tab === 'chat' && (
        <Card className="border-border">
          <CardContent className="p-4 sm:p-6 flex flex-col gap-4 min-h-[500px]">
            <p className="border-b border-border pb-3 text-sm text-muted-foreground">Answers use the weather for {city} and {newsCategory} news.</p>

            {/* Quick questions */}
            {messages.length === 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 py-2">
                {QUICK_QUERIES.map(q => (
                  <Button
                    key={q}
                    variant="outline"
                    onClick={() => sendChat(q)}
                    disabled={chatLoading}
                    className="justify-start text-xs h-auto py-2.5 px-3 whitespace-normal text-left font-normal"
                  >
                    {q}
                  </Button>
                ))}
              </div>
            )}

            {/* Messages */}
            <div className="flex-1 overflow-y-auto space-y-4 max-h-[420px] pr-1">
              {messages.map(msg => (
                <div key={msg.id} className={`flex min-w-0 gap-2 sm:gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`min-w-0 max-w-[calc(100%_-_2.25rem)] rounded-lg p-3 text-xs sm:max-w-[85%] sm:p-4 sm:text-sm ${
                    msg.role === 'user'
                      ? 'border border-border bg-secondary text-foreground'
                      : 'text-foreground'
                  }`}>
                    {msg.role === 'assistant'
                      ? <MiniMarkdown text={msg.content} />
                      : <p className="leading-relaxed">{msg.content}</p>
                    }
                    <p className={`text-xs mt-1.5 text-right text-muted-foreground`}>
                      {msg.ts.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
              ))}

              {chatLoading && <Thinking label="Looking that up" />}
              <div ref={chatEndRef} />
            </div>

            {/* Chat input */}
            <div className="flex min-w-0 items-center gap-2 border-t border-border pt-2">
              <Input
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat() } }}
                placeholder="Ask about weather forecasts, news updates, or travel advice..."
                disabled={chatLoading}
                className="flex-1 text-xs sm:text-sm"
              />
              <Button
                onClick={() => sendChat()}
                disabled={!chatInput.trim() || chatLoading}
                size="icon"
                className="shrink-0"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
