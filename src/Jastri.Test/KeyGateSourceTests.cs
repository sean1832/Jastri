using Jastri.Core;
using Jastri.Desktop.ViewModels;

namespace Jastri.Test;

/// <summary>
/// Which source answers whether a field takes key edits. The form is drawn from the schema, so
/// a field on screen with no value written yet still has to answer the same as one with a value.
/// </summary>
public class KeyGateSourceTests
{
    // the schema names a group and a key inside it, and the file holds neither yet
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "site": {
              "type": "object",
              "properties": {
                "name": { "type": "string" },
                "city": { "type": "string" }
              }
            }
          }
        }
        """;

    private const string EmptyDataJson = "{ }";

    private const string FilledDataJson = """
        { "site": { "name": "Home", "city": "Perth" } }
        """;

    private static DocumentViewModel Form(string dataJson)
    {
        Document document = Document.Parse(dataJson, SchemaJson);
        return new DocumentViewModel(document) { IsDesignMode = true };
    }

    [Fact]
    public void CanEditKeyAt_DoesNotDependOnAValueBeingWritten()
    {
        using DocumentViewModel filled = Form(FilledDataJson);
        using DocumentViewModel empty = Form(EmptyDataJson);

        Assert.True(filled.CanEditKeyAt("/site/name"));
        Assert.True(empty.CanEditKeyAt("/site/name"));
    }

    [Fact]
    public void CanAddKeyAt_DoesNotDependOnAValueBeingWritten()
    {
        using DocumentViewModel filled = Form(FilledDataJson);
        using DocumentViewModel empty = Form(EmptyDataJson);

        Assert.True(filled.CanAddKeyAt("/site"));
        Assert.True(empty.CanAddKeyAt("/site"));
    }

    [Fact]
    public void CanDragField_DoesNotDependOnAValueBeingWritten()
    {
        using DocumentViewModel empty = Form(EmptyDataJson);

        Assert.True(empty.CanDragField("/site/name"));
    }

    [Fact]
    public void CanEditKeyAt_OnAListRow_StaysRefused()
    {
        // a row index is not a key, and the row has its own controls
        Document document = Document.Parse(RowDataJson, RowSchemaJson);
        using var form = new DocumentViewModel(document) { IsDesignMode = true };

        Assert.False(form.CanEditKeyAt("/blocks/0"));
        Assert.True(form.CanEditKeyAt("/blocks/0/a"));
    }

    private const string RowSchemaJson = """
        {
          "type": "object",
          "properties": {
            "blocks": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": { "a": { "type": "integer" } }
              }
            }
          }
        }
        """;

    private const string RowDataJson = """
        { "blocks": [ { "a": 1 } ] }
        """;
}
