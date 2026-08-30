using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class FieldSettingsBoundsTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "price": { "type": "number" },
            "count": { "type": "integer" },
            "title": { "type": "string" }
          }
        }
        """;

    private const string DataJson = """
        {
          "price": 1.5,
          "count": 3,
          "title": "Hello"
        }
        """;

    private static DocumentViewModel Sample(bool designMode, out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document) { IsDesignMode = designMode };
    }

    private static JsonNode? Schema(Document document, string pointer)
    {
        JsonPointer.TryResolve(document.SchemaRoot, pointer, out JsonNode? node);
        return node;
    }

    private static NumberFieldViewModel Number(DocumentViewModel form, string pointer)
    {
        foreach (FieldViewModel field in form.Fields)
        {
            if (field.Pointer == pointer && field is NumberFieldViewModel number)
                return number;
        }
        throw new InvalidOperationException("No number field for " + pointer);
    }

    [Fact]
    public void ShowBounds_OnANumber_IsTrue()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/price");

        Assert.True(form.Settings!.ShowBounds);
    }

    [Fact]
    public void ShowBounds_OnAString_IsFalse()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/title");

        Assert.False(form.Settings!.ShowBounds);
    }

    [Fact]
    public void Minimum_Written_LandsInTheSchema()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");

        form.Settings!.Minimum = "0.5";

        Assert.Equal(0.5, Schema(document, "/properties/price/minimum")?.GetValue<double>());
    }

    [Fact]
    public void Minimum_Written_ReadsBackAsItself()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/price");

        form.Settings!.Minimum = "0.5";

        Assert.Equal("0.5", form.Settings!.Minimum);
    }

    [Fact]
    public void Minimum_Cleared_DropsTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");
        form.Settings!.Minimum = "0.5";

        form.Settings!.Minimum = "";

        Assert.Null(Schema(document, "/properties/price/minimum"));
    }

    [Fact]
    public void Minimum_AboveTheMaximum_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");
        form.Settings!.Maximum = "10";

        form.Settings!.Minimum = "20";

        Assert.Null(Schema(document, "/properties/price/minimum"));
        Assert.Equal("The minimum cannot be above the maximum.", form.Notice);
    }

    [Fact]
    public void Maximum_BelowTheMinimum_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");
        form.Settings!.Minimum = "10";

        form.Settings!.Maximum = "5";

        Assert.Null(Schema(document, "/properties/price/maximum"));
        Assert.Equal("The maximum cannot be below the minimum.", form.Notice);
    }

    [Fact]
    public void Minimum_OnAnInteger_RefusesAFraction()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");

        form.Settings!.Minimum = "2.5";

        Assert.Null(Schema(document, "/properties/count/minimum"));
    }

    [Fact]
    public void MultipleOf_Zero_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");

        form.Settings!.MultipleOf = "0";

        Assert.Null(Schema(document, "/properties/price/multipleOf"));
        Assert.Equal("A step must be above zero.", form.Notice);
    }

    [Fact]
    public void MultipleOf_Written_SetsTheSpinnerStep()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/price");

        form.Settings!.MultipleOf = "0.5";

        Assert.Equal(0.5m, Number(form, "/price").Increment);
    }

    [Fact]
    public void Minimum_InEditMode_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);
        form.SelectField("/price");

        form.Settings!.Minimum = "0.5";

        Assert.Null(Schema(document, "/properties/price/minimum"));
        Assert.Equal("", form.Settings!.Minimum);
    }

    [Fact]
    public void Minimum_Written_LeavesTheDataAlone()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");

        form.Settings!.Minimum = "0.5";

        Assert.Equal(1.5, document.Root?["price"]?.GetValue<double>());
    }
}
