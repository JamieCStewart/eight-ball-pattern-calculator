import { APOLLO_II } from '../physics/config';
import { TableView } from './TableView';

const mm = (metres: number) => (metres * 1000).toFixed(1);

export function App() {
  return (
    <main>
      <h1>Eight-Ball Pattern Calculator</h1>
      <TableView table={APOLLO_II} />
      <p>
        Playing surface {mm(APOLLO_II.length)} × {mm(APOLLO_II.width)} mm, drawn to scale. Baulk end
        on the left.
      </p>
    </main>
  );
}
