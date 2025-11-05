// app/routes/app.customers.jsx
import { authenticate } from "../shopify.server";
import { useLoaderData } from "react-router";

export async function loader({ request }) {
  const { admin } = await authenticate.admin(request); // ensures session and gives GraphQL client [web:157]
  const QUERY = `#graphql
    query Customers($first: Int!, $after: String) {
      customers(first: $first, after: $after, sortKey: CREATED_AT, reverse: true) {
        edges {
          cursor
          node {
            id
            displayName
            email
            phone
            numberOfOrders
          }
        }
        pageInfo { hasNextPage endCursor }
      }
    }`;
  const resp = await admin.graphql(QUERY, { variables: { first: 25 } });      // Admin GraphQL client from package [web:48]
  const json = await resp.json();
  const edges = json?.data?.customers?.edges || [];
  return new Response(JSON.stringify({ rows: edges.map(e => e.node) }), {
    headers: { "Content-Type": "application/json" },
  });
}

export default function CustomersPage() {
  const { rows } = useLoaderData();
  return (
    <s-page heading="Customers" inlineSize="large">
      <s-section padding="none">
        <s-table>
          <s-table-header-row>
            <s-table-header>Name</s-table-header>
            <s-table-header>Email</s-table-header>
            <s-table-header format="numeric">Orders placed</s-table-header>
            <s-table-header>Phone</s-table-header>
          </s-table-header-row>
          <s-table-body>
            {rows.map((c) => (
              <s-table-row key={c.id}>
                <s-table-cell>{c.displayName || "-"}</s-table-cell>
                <s-table-cell>{c.email || "-"}</s-table-cell>
                <s-table-cell>{c.numberOfOrders ?? 0}</s-table-cell>
                <s-table-cell>{c.phone || "-"}</s-table-cell>
              </s-table-row>
            ))}
          </s-table-body>
        </s-table>
      </s-section>
    </s-page>
  );
}
