import { QuoteForm, type Quote } from './QuoteForm';

export function QuotePage({ quote }: { quote: Quote }) {
  return (
    <div>
      <header>
        <h1>Quote for {quote.customer}</h1>
      </header>
      <main>
        <QuoteForm initial={quote} />
      </main>
    </div>
  );
}
