---
name: mermaid-sitemap-templates
description: "Use when drawing a sitemap diagram in Mermaid: skeletons for software, blog, shop, docs and local business sites, plus hub pages, before and after views and status colours."
---
# Mermaid sitemap templates

Read when: you need to draw a site's page tree.

Copy the closest skeleton, delete what the site lacks, add real pages. One node per page with a unique short id and a quoted label (slashes and brackets break unquoted labels). Show repeating pages as one node with a path pattern. Never use `end` in lower case as an id or bare label; it breaks a flowchart.

## Software marketing site

```mermaid
flowchart TD
  home["Home /"] --> feat["Features /features"]
  feat --> feat1["Feature page /features/name"]
  home --> price["Pricing /pricing"]
  home --> cust["Customers /customers"]
  cust --> case["Case study /customers/name"]
  home --> res["Resources /resources"]
  res --> blog["Blog, templates, guides"]
  home --> integ["Integrations /integrations"]
  home --> docs["Docs /docs"]
  home --> about["About /about"]
  about --> contact["Careers, contact"]
  home --> comp["Compare /compare/name"]
  home --> legal["Privacy, terms"]
```

Header: about 6 items plus one call to action.

## Content site and shop

```mermaid
flowchart TD
  home["Home /"] --> blog["Blog /blog"]
  blog --> cat["Category /blog/category"]
  cat --> post["Post /blog/slug"]
  home --> news["Newsletter"]
  home --> res["Guides and tools /resources"]
  home --> about["About, contact, legal"]
```

```mermaid
flowchart TD
  home["Home /"] --> shop["Shop /shop"]
  shop --> cat["Category /shop/cat"]
  cat --> sub["Subcategory /shop/cat/sub"]
  sub --> prod["Product /product/slug"]
  home --> coll["Collections, sale, blog"]
  home --> help["Help: FAQ, shipping, returns"]
  home --> acct["Cart, account"]
  home --> about["About, contact, legal"]
```

## Documentation

```mermaid
flowchart TD
  home["Docs home /docs"] --> gs["Getting started"]
  gs --> setup["Install, quick start, configuration"]
  home --> guides["Guides /docs/guides/name"]
  home --> api["API reference /docs/api"]
  api --> apip["Auth, endpoints, webhooks"]
  home --> more["Examples, changelog, FAQ"]
```

## Local business

```mermaid
flowchart TD
  home["Home /"] --> serv["Services /services"]
  serv --> one["One service /services/name"]
  home --> loc["Location /locations/name"]
  home --> about["About /about"]
  home --> work["Work or testimonials"]
  home --> contact["Contact, legal"]
```

Add location pages only when each has distinct content.

## Product plus content

Start from the software skeleton and add solutions (by use case, by industry), a blog and resources (guides, webinars, case studies) under home.

## Hub pages, links and changes

Solid arrows are parent and child; dotted arrows are cross links, used sparingly. A hub with a header zone:

```mermaid
flowchart TD
  subgraph header["Header"]
    hub["Hub /topic"]
  end
  hub --> a["Article A"]
  hub --> b["Article B"]
  a -.-> b
```

Before and after, with a status in each label, since colour alone is not enough:

```mermaid
flowchart TD
  subgraph before["Before"]
    h1["Home (keep)"] --> g1["Guides (move)"]
    h1 --> p1["Old promo (remove)"]
  end
  subgraph after["After"]
    h2["Home (keep)"] --> r2["Resources (new)"]
    r2 --> g2["Guides (move)"]
  end
  classDef keep stroke:#666,stroke-width:1px
  classDef new stroke:#2a7,stroke-width:3px
  classDef move stroke:#d80,stroke-width:3px
  classDef remove stroke:#c33,stroke-dasharray:5 5
  class h1,h2 keep
  class r2 new
  class g1,g2 move
  class p1 remove
```

## Before you share

- Render it. Label support differs between hosts, so keep labels plain.
- Every page has a parent; an unconnected node is an orphan.
- Important pages sit within about three clicks of home. A menu with 20 or more items wants another level.
- Past 30 to 40 nodes, split by section. A handful of pages needs only an indented list.
- A diagram is not a URL plan: list redirects for moved and removed paths separately.
