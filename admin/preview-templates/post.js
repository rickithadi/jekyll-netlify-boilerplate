import htm from "https://unpkg.com/htm?module";

const html = htm.bind(h);

// Preview component for a Post
const Post = createClass({
  render() {
    const entry = this.props.entry;

    return html`
      <main>
        <article>
          <h1>${entry.getIn(["data", "title"], null)}</h1>
          <p>
            <small>
              <time>${entry.getIn(["data", "date"], "")}</time>
              by ${entry.getIn(["data", "author"], "Author")}
            </small>
          </p>

          <p>${entry.getIn(["data", "intro_paragraph"], "")}</p>

          ${this.props.widgetFor("body")}
        </article>
      </main>
    `;
  }
});

export default Post;
